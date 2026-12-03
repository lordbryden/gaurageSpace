const mongoose = require('mongoose');
const Car = require('../models/car.model');
const User = require('../models/user.model');
const Booking = require('../models/booking.model');
const { runCarVerification } = require('../services/carVerifier');

// Escape user-supplied strings before dropping them into a regex so odd
// characters (like "(", ".", etc.) can't break the query or trigger ReDoS.
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findCarForUserOrAdmin = (id, user) => {
    const isAdmin = user.role === 'admin' || user.role === 'super_admin';
    return isAdmin ? Car.findById(id) : Car.findOne({ _id: id, owner: user._id });
};

// Builds the shared make/model/year/price/q filter applied by the three list
// endpoints. Returns {} when no filter params are present.
const buildCarFilter = (q) => {
    const filter = {};

    if (q.make) filter.make = { $regex: escapeRegex(q.make), $options: 'i' };
    if (q.model) filter.model = { $regex: escapeRegex(q.model), $options: 'i' };

    if (q.year) {
        filter.year = Number(q.year);
    } else if (q.yearMin || q.yearMax) {
        filter.year = {};
        if (q.yearMin) filter.year.$gte = Number(q.yearMin);
        if (q.yearMax) filter.year.$lte = Number(q.yearMax);
    }

    if (q.priceMin || q.priceMax) {
        filter.price = {};
        if (q.priceMin) filter.price.$gte = Number(q.priceMin);
        if (q.priceMax) filter.price.$lte = Number(q.priceMax);
    }

    if (q.q) {
        const re = { $regex: escapeRegex(q.q), $options: 'i' };
        filter.$or = [{ make: re }, { model: re }, { description: re }];
    }

    if (q.premiumVerified !== undefined) {
        filter.premiumVerified = q.premiumVerified === 'true' || q.premiumVerified === true;
    }
    if (q.verified) filter.verified = q.verified;

    return filter;
};

// req.files comes from multer.fields() as { fieldname: [files] } for the
// create/update routes, or from multer.array('images') as a flat array for
// the legacy parkCar route. These helpers handle both shapes.
const firstUploadedPath = (req, field) => {
    const files = req.files;
    if (files && !Array.isArray(files) && files[field] && files[field][0]) {
        return `/cars/${files[field][0].filename}`;
    }
    return null;
};

const uploadedImagePaths = (req) => {
    const files = req.files;
    if (Array.isArray(files)) return files.map((f) => `/cars/${f.filename}`);
    if (files && Array.isArray(files.images)) return files.images.map((f) => `/cars/${f.filename}`);
    if (req.file) return [`/cars/${req.file.filename}`];
    return [];
};

// POST /api/cars - Create new car (for sale, rent, garage)
exports.createCar = async(req, res) => {
    try {
        const {
            make,
            model,
            year,
            vin,
            description,
            price,
            rentalPrice,
            status = 'available',
            inGarage = false,
            forSale = false,
            forRent = false,
            fuelType,
            transmission,
            color,
            bodyType,
            mileage,
            verified,
            premiumVerified,
        } = req.body;
        const owner = req.user._id;
        const isAdmin = req.user.role === 'admin' || req.user.role === 'super_admin';

        const existingCar = await Car.findOne({ vin, owner });
        if (existingCar) {
            return res.status(400).json({ success: false, message: 'Car with VIN already exists' });
        }

        // ID card: prefer a per-car upload, otherwise inherit from the user's
        // profile if they've already provided one.
        const idCardFront = firstUploadedPath(req, 'idCardFront') || req.user.idCardFront || null;
        const idCardBack = firstUploadedPath(req, 'idCardBack') || req.user.idCardBack || null;

        const car = new Car({
            owner,
            make,
            model,
            year,
            vin,
            description,
            price,
            rentalPrice,
            status,
            inGarage,
            forSale,
            forRent,
            fuelType: fuelType || null,
            transmission: transmission || null,
            color: color || null,
            bodyType: bodyType || null,
            mileage: mileage !== undefined && mileage !== '' ? Number(mileage) : null,
            // Only admin / super_admin can pre-mark a car as verified.
            verified: isAdmin && (verified === 'verified' || verified === true || verified === 'true')
                ? 'verified'
                : 'unverified',
            // Admin / super_admin uploads are auto-premium. They can opt out
            // by explicitly sending premiumVerified=false in the body.
            premiumVerified: isAdmin && premiumVerified !== false && premiumVerified !== 'false',
            images: uploadedImagePaths(req),
            carteGrise: firstUploadedPath(req, 'carteGrise'),
            customerDocument: firstUploadedPath(req, 'customerDocument'),
            salesCertificate: firstUploadedPath(req, 'salesCertificate'),
            idCardFront,
            idCardBack,
        });

        await car.save();

        // Auto-promote regular users to merchant on their first car upload.
        const ownerUpdate = { $addToSet: { cars: car._id } };
        if (req.user.role === 'regular') ownerUpdate.$set = { role: 'merchant' };
        await User.findByIdAndUpdate(owner, ownerUpdate);

        // Kick off AI verification in the background. Skipped automatically
        // when the car was admin-pre-verified or has no image. Errors are
        // swallowed inside the verifier — must never affect car creation.
        if (car.verified !== 'verified' && car.images && car.images.length) {
            runCarVerification(car._id);
        }

        res.status(201).json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/park - Legacy garage park
exports.parkCar = async(req, res) => {
    try {
        const { make, model, year, vin, description, price } = req.body;
        const owner = req.user._id;

        let car = await Car.findOne({ vin, owner });
        if (car) {
            car.status = 'parked';
            car.inGarage = true;
        } else {
            car = new Car({
                owner,
                make,
                model,
                year,
                vin,
                description,
                price,
                status: 'parked',
                inGarage: true,
                images: uploadedImagePaths(req),
            });
        }

        await car.save();
        await User.findByIdAndUpdate(owner, { $addToSet: { cars: car._id } });

        res.status(201).json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/collect/:id
exports.collectCar = async(req, res) => {
    try {
        const car = await findCarForUserOrAdmin(req.params.id, req.user);
        if (!car) return res.status(404).json({ success: false, message: 'Car not yours' });

        car.status = 'available';
        car.inGarage = false;
        await car.save();

        res.json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/buy/:id
exports.buyCar = async(req, res) => {
    try {
        const car = await Car.findOne({ _id: req.params.id, status: 'available', forSale: true });
        if (!car) return res.status(404).json({ success: false, message: 'Car not available for sale' });

        car.owner = req.user._id;
        car.forSale = false;
        await car.save();
        await User.findByIdAndUpdate(req.user._id, { $addToSet: { cars: car._id } });

        res.json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/sell/:id
exports.sellCar = async(req, res) => {
    try {
        const { price } = req.body;
        const car = await findCarForUserOrAdmin(req.params.id, req.user);
        if (!car) return res.status(404).json({ success: false, message: 'Car not yours' });

        car.forSale = true;
        if (price) car.price = price;
        await car.save();

        res.json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/rent/:id
exports.rentCar = async(req, res) => {
    try {
        const car = await Car.findOne({ _id: req.params.id, status: 'available', forRent: true });
        if (!car) return res.status(404).json({ success: false, message: 'Car not available for rent' });

        car.status = 'rented';
        await car.save();

        res.json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/rent-list/:id
exports.listForRent = async(req, res) => {
    try {
        const { rentalPrice } = req.body;
        const car = await findCarForUserOrAdmin(req.params.id, req.user);
        if (!car) return res.status(404).json({ success: false, message: 'Car not yours' });

        car.forRent = true;
        if (rentalPrice) car.rentalPrice = rentalPrice;
        await car.save();

        res.json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// PUT /api/cars/:id
exports.updateCar = async(req, res) => {
    try {
        // Strip verified / premiumVerified from the payload unless the caller
        // is admin — otherwise anyone could self-verify via PUT.
        const isAdmin = req.user.role === 'admin' || req.user.role === 'super_admin';
        const car = await findCarForUserOrAdmin(req.params.id, req.user);
        if (!car) return res.status(404).json({ success: false, message: 'Car not found' });

        if (!isAdmin) {
            if (req.body.verified !== undefined) delete req.body.verified;
            if (req.body.premiumVerified !== undefined) delete req.body.premiumVerified;
        }

        Object.assign(car, req.body);

        const removedImages = req.body.removeImages;
        if (removedImages) {
            const removeList = Array.isArray(removedImages) ? removedImages : [removedImages];
            car.images = car.images.filter((image) => !removeList.includes(image));
            delete req.body.removeImages;
        }

        // Append newly uploaded images to the existing list rather than
        // replacing — matches the advert update behavior.
        const newImages = uploadedImagePaths(req);
        if (newImages.length) car.images.push(...newImages);

        // Replace doc fields if a new file was uploaded for them.
        const docFields = ['carteGrise', 'customerDocument', 'salesCertificate', 'idCardFront', 'idCardBack'];
        for (const field of docFields) {
            const newPath = firstUploadedPath(req, field);
            if (newPath) car[field] = newPath;
        }

        await car.save();

        // Re-verify in the background when new images are added. Skip if
        // the car is already admin-verified — admin's decision wins.
        if (newImages.length && car.verified !== 'verified') {
            runCarVerification(car._id);
        }

        res.json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/promote-phone/:phone — marks every car owned by the user
// with this phone as premiumVerified=true. One-shot helper. Idempotent.
exports.promotePhoneCars = async(req, res) => {
    try {
        const { phone } = req.params;
        if (!phone) return res.status(400).json({ success: false, message: 'phone is required' });

        const user = await User.findOne({ phone }, '_id phone');
        if (!user) return res.status(404).json({ success: false, message: `No user with phone ${phone}` });

        const result = await Car.updateMany({ owner: user._id }, { $set: { premiumVerified: true } }
        );

        res.json({
            success: true,
            message: `Marked ${result.modifiedCount} car(s) as premiumVerified for phone ${phone}`,
            data: {
                phone,
                userId: user._id,
                carsMatched: result.matchedCount,
                carsModified: result.modifiedCount,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// TEMPORARY: bulk-verify every car. Intended for testing the
// verified-badge UX without manually clicking through each car. Remove this
// endpoint (and its route) before going live.
exports.verifyAllCars = async(req, res) => {
    try {
        const result = await Car.updateMany({}, {
            $set: { verified: 'verified', flagged: false },
        });
        res.json({
            success: true,
            message: `Marked ${result.modifiedCount} cars as verified`,
            data: {
                matched: result.matchedCount,
                modified: result.modifiedCount,
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/:id/verify — admin / super_admin only. Body shapes:
//   { verified: "verified" }              → verified=verified, flagged=false
//   { verified: "unverified" }             → verified=unverified, flagged unchanged
//   { verified: "flagged" }                → verified=unverified, flagged=true
//   { verified: "unverified", flagged: true }  → explicit
//   { flagged: true|false }                → set flagged only, leave verified alone
//   { premiumVerified: true|false }        → set premium badge (independent)
// Any combination of the three keys can be sent in one call.
// Booleans true/false are still accepted for the verified field as a
// convenience for older clients.
exports.setCarVerification = async(req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid car id' });
        }

        const { verified: rawVerified, flagged: rawFlagged, premiumVerified: rawPremium } = req.body;
        const updates = {};
        let touched = false;

        if (rawVerified !== undefined) {
            if (rawVerified === 'verified' || rawVerified === true || rawVerified === 'true') {
                updates.verified = 'verified';
                // Verifying clears any prior flag — a confirmed car can't
                // simultaneously be a flagged "not a car".
                updates.flagged = false;
            } else if (rawVerified === 'unverified' || rawVerified === false || rawVerified === 'false') {
                updates.verified = 'unverified';
            } else if (rawVerified === 'flagged') {
                updates.verified = 'unverified';
                updates.flagged = true;
            } else {
                return res.status(400).json({
                    success: false,
                    message: 'verified must be "verified", "unverified", or "flagged"',
                });
            }
            touched = true;
        }

        // Independent flagged setting (or override the implicit flagged=false
        // from a "verified" call). Explicit always wins.
        if (rawFlagged !== undefined) {
            if (rawFlagged === true || rawFlagged === 'true') updates.flagged = true;
            else if (rawFlagged === false || rawFlagged === 'false') updates.flagged = false;
            else {
                return res.status(400).json({
                    success: false,
                    message: 'flagged must be true or false',
                });
            }
            touched = true;
        }

        // premiumVerified is independent from verified/flagged.
        if (rawPremium !== undefined) {
            if (rawPremium === true || rawPremium === 'true') updates.premiumVerified = true;
            else if (rawPremium === false || rawPremium === 'false') updates.premiumVerified = false;
            else {
                return res.status(400).json({
                    success: false,
                    message: 'premiumVerified must be true or false',
                });
            }
            touched = true;
        }

        if (!touched) {
            return res.status(400).json({
                success: false,
                message: 'Body must include "verified", "flagged", and/or "premiumVerified"',
            });
        }

        const car = await Car.findById(req.params.id);
        if (!car) return res.status(404).json({ success: false, message: 'Car not found' });

        Object.assign(car, updates);
        await car.save();

        res.json({
            success: true,
            message: `Car updated: verified=${car.verified}, flagged=${car.flagged}, premiumVerified=${car.premiumVerified}`,
            data: car,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// POST /api/cars/:id/premium — admin / super_admin only. Flips the premium
// badge on a specific car. Same endpoint is used to turn it off:
//   { "premiumVerified": true }   → on
//   { "premiumVerified": false }  → off
exports.setCarPremium = async(req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid car id' });
        }

        const raw = req.body.premiumVerified;
        let value;
        if (raw === true || raw === 'true') value = true;
        else if (raw === false || raw === 'false') value = false;
        else {
            return res.status(400).json({
                success: false,
                message: 'Body must include "premiumVerified": true or false',
            });
        }

        const car = await Car.findByIdAndUpdate(
            req.params.id, { $set: { premiumVerified: value } }, { new: true }
        );
        if (!car) return res.status(404).json({ success: false, message: 'Car not found' });

        res.json({
            success: true,
            message: `Car premiumVerified set to ${value}`,
            data: car,
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// DELETE /api/cars/:id
exports.deleteCar = async(req, res) => {
    try {
        const car = await findCarForUserOrAdmin(req.params.id, req.user);
        if (!car) return res.status(404).json({ success: false, message: 'Car not found' });

        await User.findByIdAndUpdate(car.owner, { $pull: { cars: req.params.id } });
        await car.deleteOne();

        res.json({ success: true, message: 'Car deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/cars/available
exports.getAvailableCars = async(req, res) => {
    try {
        const { page = 1, limit = 10, forSale, forRent, status = 'available' } = req.query;
        const query = {...buildCarFilter(req.query), status: status.split(',') };
        if (forSale !== undefined) query.forSale = forSale === 'true';
        if (forRent !== undefined) query.forRent = forRent === 'true';

        const cars = await Car.find(query)
            .populate('owner', 'name phone')
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .sort({ createdAt: -1 });

        const total = await Car.countDocuments(query);

        res.json({
            success: true,
            data: cars,
            pagination: { page: +page, limit: +limit, total, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/cars/:id — admin / super_admin detail view.
exports.getCarById = async(req, res) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: 'Invalid car ID' });
        }

        let query = Car.findById(req.params.id).populate('owner', 'name phone email image verified');
        const isAdmin = req.user?.role === 'admin' || req.user?.role === 'super_admin';
        if (!isAdmin) {
            // Vehicle detail is public, but owner and transaction documents are private.
            query = query.select('-carteGrise -customerDocument -salesCertificate -idCardFront -idCardBack');
        }
        const car = await query;
        if (!car) return res.status(404).json({ success: false, message: 'Car not found' });

        res.json({ success: true, data: car });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/cars/home — premium-verified cars only. These are the curated
// listings shown on the home page.
exports.getHomeCars = async(req, res) => {
    try {
        const { page = 1, limit = 10 } = req.query;
        const query = {
            ...buildCarFilter(req.query),
            status: 'available',
            premiumVerified: true,
        };

        const pageNum = Math.max(1, Number(page));
        const limitNum = Math.max(1, Number(limit));

        const cars = await Car.find(query)
            .populate('owner', 'name phone')
            .sort({ createdAt: -1 })
            .skip((pageNum - 1) * limitNum)
            .limit(limitNum);

        const total = await Car.countDocuments(query);

        res.json({
            success: true,
            data: cars,
            pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/cars/marketplace — non-premium available cars. The general
// marketplace listing; premium cars live in /home only.
exports.getMarketplaceCars = async(req, res) => {
    try {
        const { page = 1, limit = 10 } = req.query;
        const query = {
            ...buildCarFilter(req.query),
            status: 'available',
            premiumVerified: false,
        };

        const pageNum = Math.max(1, Number(page));
        const limitNum = Math.max(1, Number(limit));

        const cars = await Car.find(query)
            .populate('owner', 'name phone')
            .sort({ createdAt: -1 })
            .skip((pageNum - 1) * limitNum)
            .limit(limitNum);

        const total = await Car.countDocuments(query);

        res.json({
            success: true,
            data: cars,
            pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/cars/feed — personalized car feed. Scores candidates against the
// caller's wishlist + booking history, with a random tiebreaker so the order
// shuffles each call. Cars the caller already owns or has wishlisted are
// excluded so the feed surfaces *new* recommendations.
exports.getCarFeed = async(req, res) => {
    try {
        const userId = req.user._id;
        const { page = 1, limit = 10 } = req.query;
        const pageNum = Math.max(1, Number(page));
        const limitNum = Math.max(1, Number(limit));

        // Pull signals: wishlisted cars + recent bookings. Both are populated
        // so we can read their attributes (make, bodyType, fuelType).
        const user = await User.findById(userId, 'wishlist').populate('wishlist');
        const wishlistCars = user ? user.wishlist || [] : [];

        const recentBookings = await Booking.find({ user: userId })
            .populate('car')
            .sort({ createdAt: -1 })
            .limit(20);
        const bookedCars = recentBookings.map((b) => b.car).filter(Boolean);

        // Aggregate "liked" attributes — lowercase for case-insensitive match.
        const likedMakes = new Set();
        const likedBodyTypes = new Set();
        const likedFuelTypes = new Set();
        for (const c of [...wishlistCars, ...bookedCars]) {
            if (c.make) likedMakes.add(String(c.make).toLowerCase());
            if (c.bodyType) likedBodyTypes.add(String(c.bodyType).toLowerCase());
            if (c.fuelType) likedFuelTypes.add(String(c.fuelType).toLowerCase());
        }

        const wishlistIds = wishlistCars.map((c) => c._id);
        const match = {
            status: 'available',
            owner: { $ne: new mongoose.Types.ObjectId(userId) },
            _id: { $nin: wishlistIds },
        };

        const pipeline = [
            { $match: match },
            {
                $addFields: {
                    _score: {
                        $add: [
                            { $cond: [{ $in: [{ $toLower: { $ifNull: ['$make', ''] } }, [...likedMakes]] }, 10, 0] },
                            { $cond: [{ $in: [{ $toLower: { $ifNull: ['$bodyType', ''] } }, [...likedBodyTypes]] }, 5, 0] },
                            { $cond: [{ $in: [{ $toLower: { $ifNull: ['$fuelType', ''] } }, [...likedFuelTypes]] }, 3, 0] },
                            // Random tiebreaker (0..5). Without signals this
                            // is the only score, so users with no history
                            // still get a varied feed each call.
                            { $multiply: [{ $rand: {} }, 5] },
                            // Small bonus for premiumVerified cars so they
                            // surface slightly more often.
                            { $cond: ['$premiumVerified', 2, 0] },
                        ],
                    },
                },
            },
            { $sort: { _score: -1, createdAt: -1 } },
            { $skip: (pageNum - 1) * limitNum },
            { $limit: limitNum },
        ];

        const cars = await Car.aggregate(pipeline);
        await Car.populate(cars, [{ path: 'owner', select: 'name phone' }]);

        const total = await Car.countDocuments(match);

        res.json({
            success: true,
            data: cars,
            pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
            signals: {
                wishlistCount: wishlistCars.length,
                bookingCount: bookedCars.length,
                likedMakes: [...likedMakes],
            },
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/cars/user/:userId/sale - User's cars for sale
exports.getUserSaleCars = async(req, res) => {
    try {
        const { userId } = req.params;
        const { page = 1, limit = 10 } = req.query;

        const query = {...buildCarFilter(req.query), owner: userId, forSale: true };

        const cars = await Car.find(query)
            .populate('owner', 'name phone')
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .sort({ createdAt: -1 });

        const total = await Car.countDocuments(query);

        res.json({
            success: true,
            data: cars,
            pagination: { page: +page, limit: +limit, total, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/cars/user/:userId/rent - User's cars for rent
exports.getUserRentCars = async(req, res) => {
    try {
        const { userId } = req.params;
        const { page = 1, limit = 10 } = req.query;

        const query = {...buildCarFilter(req.query), owner: userId, forRent: true };

        const cars = await Car.find(query)
            .populate('owner', 'name phone')
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .sort({ createdAt: -1 });

        const total = await Car.countDocuments(query);

        res.json({
            success: true,
            data: cars,
            pagination: { page: +page, limit: +limit, total, pages: Math.ceil(total / limit) }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/cars/search - Full-text search + facets for dropdown UIs.
// Returns matching cars alongside a `facets` object listing the distinct
// makes, models, and years present in the result set so the frontend can
// populate "narrow down" selectors without a separate request.
exports.searchCars = async(req, res) => {
    try {
        const {
            q,
            make,
            model,
            status,
            forSale,
            forRent,
            yearMin,
            yearMax,
            priceMin,
            priceMax,
            page = 1,
            limit = 20,
            sort = 'recent'
        } = req.query;

        const filter = {};

        // Free-text: matches anywhere in make / model / description.
        if (q) {
            const re = { $regex: escapeRegex(q), $options: 'i' };
            filter.$or = [{ make: re }, { model: re }, { description: re }];
        }

        // make/model from dropdown selections — exact match (case-insensitive),
        // comma-separated for multi-select.
        const toExactInList = (value) => ({
            $in: String(value)
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .map((v) => new RegExp(`^${escapeRegex(v)}$`, 'i'))
        });
        if (make) filter.make = toExactInList(make);
        if (model) filter.model = toExactInList(model);

        if (yearMin || yearMax) {
            filter.year = {};
            if (yearMin) filter.year.$gte = Number(yearMin);
            if (yearMax) filter.year.$lte = Number(yearMax);
        }
        if (priceMin || priceMax) {
            filter.price = {};
            if (priceMin) filter.price.$gte = Number(priceMin);
            if (priceMax) filter.price.$lte = Number(priceMax);
        }

        if (status) filter.status = { $in: String(status).split(',').map((s) => s.trim()).filter(Boolean) };
        if (forSale !== undefined) filter.forSale = forSale === 'true';
        if (forRent !== undefined) filter.forRent = forRent === 'true';

        const sortMap = {
            recent: { createdAt: -1 },
            priceAsc: { price: 1 },
            priceDesc: { price: -1 },
            yearAsc: { year: 1 },
            yearDesc: { year: -1 }
        };
        const sortBy = sortMap[sort] || sortMap.recent;

        const pageNum = Math.max(1, Number(page));
        const limitNum = Math.max(1, Number(limit));

        const [cars, total, facetsResult] = await Promise.all([
            Car.find(filter)
                .populate('owner', 'name phone')
                .sort(sortBy)
                .skip((pageNum - 1) * limitNum)
                .limit(limitNum),
            Car.countDocuments(filter),
            Car.aggregate([
                { $match: filter },
                {
                    $facet: {
                        makes: [
                            { $group: { _id: '$make', count: { $sum: 1 } } },
                            { $project: { _id: 0, make: '$_id', count: 1 } },
                            { $sort: { count: -1, make: 1 } }
                        ],
                        models: [
                            { $group: { _id: { make: '$make', model: '$model' }, count: { $sum: 1 } } },
                            { $project: { _id: 0, make: '$_id.make', model: '$_id.model', count: 1 } },
                            { $sort: { count: -1, model: 1 } }
                        ],
                        years: [
                            { $group: { _id: '$year', count: { $sum: 1 } } },
                            { $project: { _id: 0, year: '$_id', count: 1 } },
                            { $sort: { year: -1 } }
                        ]
                    }
                }
            ])
        ]);

        const facets = facetsResult[0] || { makes: [], models: [], years: [] };

        res.json({
            success: true,
            data: cars,
            facets,
            pagination: {
                page: pageNum,
                limit: limitNum,
                total,
                pages: Math.ceil(total / limitNum)
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
