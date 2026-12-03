const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const upload = require('../middleware/multer');
const processImages = require('../middleware/processImages');

// All file fields the create/update endpoints can receive.
const carFiles = upload.fields([
    { name: 'images', maxCount: 5 },
    { name: 'carteGrise', maxCount: 1 },
    { name: 'customerDocument', maxCount: 1 },
    { name: 'salesCertificate', maxCount: 1 },
    { name: 'idCardFront', maxCount: 1 },
    { name: 'idCardBack', maxCount: 1 },
]);
const {
    createCar,
    parkCar,
    collectCar,
    buyCar,
    sellCar,
    rentCar,
    listForRent,
    updateCar,
    deleteCar,
    getAvailableCars,
    getUserSaleCars,
    getUserRentCars,
    searchCars,
    setCarVerification,
    verifyAllCars,
    getHomeCars,
    getMarketplaceCars,
    promotePhoneCars,
    setCarPremium,
    getCarFeed,
    getCarById
} = require('../controllers/car.controller');
const optionalAuth = require('../middleware/optionalAuth');

/**
 * @swagger
 * tags:
 *  name: Cars
 *  description: Car garage and marketplace endpoints
 * securityDefinitions:
 *  bearerAuth:
 *    type: http
 *    scheme: bearer
 *    bearerFormat: JWT
 */

/**
 * @swagger
 * /api/cars:
 *  post:
 *    summary: Create new car (for sale/rent/normal) with images, docs and specs
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    requestBody:
 *      required: true
 *      content:
 *        'multipart/form-data':
 *          schema:
 *            type: object
 *            properties:
 *              make: { type: string }
 *              model: { type: string }
 *              year: { type: number }
 *              vin: { type: string }
 *              description: { type: string }
 *              price: { type: number }
 *              rentalPrice: { type: number }
 *              status:
 *                type: string
 *                enum: [available, parked, rented, sold]
 *              forSale: { type: boolean }
 *              forRent: { type: boolean }
 *              inGarage: { type: boolean }
 *              fuelType:
 *                type: string
 *                enum: [petrol, diesel, electric, hybrid, lpg, cng, other]
 *              transmission:
 *                type: string
 *                enum: [manual, automatic]
 *              color: { type: string }
 *              bodyType: { type: string }
 *              mileage: { type: number }
 *              images:
 *                type: array
 *                items: { type: string, format: binary }
 *              carteGrise:
 *                type: string
 *                format: binary
 *                description: Vehicle registration document (image or PDF)
 *              customerDocument:
 *                type: string
 *                format: binary
 *                description: Customer document (image or PDF)
 *              salesCertificate:
 *                type: string
 *                format: binary
 *                description: Sales certificate (image or PDF)
 *              idCardFront:
 *                type: string
 *                format: binary
 *                description: Owner ID card front. Falls back to the user's profile if omitted.
 *              idCardBack:
 *                type: string
 *                format: binary
 *                description: Owner ID card back. Falls back to the user's profile if omitted.
 *    responses:
 *      '201':
 *        description: Car created
 */
router.post('/', carFiles, processImages, auth, createCar);

/**
 * @swagger
 * /api/cars/park:
 *  post:
 *    summary: Park/keep car in garage with images
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    requestBody:
 *      required: true
 *      content:
 *        'multipart/form-data':
 *          schema:
 *            type: object
 *            properties:
 *              make:
 *                type: string
 *              model:
 *                type: string
 *              year:
 *                type: number
 *              vin:
 *                type: string
 *              description:
 *                type: string
 *              price:
 *                type: number
 *              images:
 *                type: array
 *                items:
 *                  type: string
 *                  format: binary
 *    responses:
 *      '201':
 *        description: Car parked with images
 */
router.post('/park', upload.array('images', 1), processImages, auth, parkCar);

/**
 * @swagger
 * /api/cars/collect/{id}:
 *  post:
 *    summary: Collect car from garage
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema:
 *          type: string
 *    responses:
 *      '200':
 *        description: Car collected
 */
router.post('/collect/:id', auth, collectCar);

/**
 * @swagger
 * /api/cars/buy/{id}:
 *  post:
 *    summary: Buy available car for sale
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema:
 *          type: string
 *    responses:
 *      '200':
 *        description: Car bought
 */
router.post('/buy/:id', auth, buyCar);

/**
 * @swagger
 * /api/cars/sell/{id}:
 *  post:
 *    summary: Put owned car for sale (set price)
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema:
 *          type: string
 *    requestBody:
 *      content:
 *        application/json:
 *          schema:
 *            type: object
 *            properties:
 *              price:
 *                type: number
 *    responses:
 *      '200':
 *        description: Car listed for sale
 */
router.post('/sell/:id', auth, sellCar);

/**
 * @swagger
 * /api/cars/rent/{id}:
 *  post:
 *    summary: Rent available car
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema:
 *          type: string
 *    responses:
 *      '200':
 *        description: Car rented
 */
router.post('/rent/:id', auth, rentCar);

/**
 * @swagger
 * /api/cars/rent-list/{id}:
 *  post:
 *    summary: List owned car for rent
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema:
 *          type: string
 *    requestBody:
 *      required: true
 *      content:
 *        application/json:
 *          schema:
 *            type: object
 *            properties:
 *              rentalPrice:
 *                type: number
 *    responses:
 *      '200':
 *        description: Car listed for rent
 */
router.post('/rent-list/:id', auth, listForRent);

/**
 * @swagger
 * /api/cars/{id}:
 *  put:
 *    summary: Update owned car (multipart — new images appended, new docs replace old)
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema:
 *          type: string
 *    requestBody:
 *      content:
 *        'multipart/form-data':
 *          schema:
 *            type: object
 *            properties:
 *              make: { type: string }
 *              model: { type: string }
 *              year: { type: number }
 *              description: { type: string }
 *              price: { type: number }
 *              rentalPrice: { type: number }
 *              fuelType: { type: string, enum: [petrol, diesel, electric, hybrid, lpg, cng, other] }
 *              transmission: { type: string, enum: [manual, automatic] }
 *              color: { type: string }
 *              bodyType: { type: string }
 *              mileage: { type: number }
 *              images:
 *                type: array
 *                items: { type: string, format: binary }
 *              carteGrise: { type: string, format: binary }
 *              customerDocument: { type: string, format: binary }
 *              salesCertificate: { type: string, format: binary }
 *              idCardFront: { type: string, format: binary }
 *              idCardBack: { type: string, format: binary }
 *    responses:
 *      '200':
 *        description: Car updated
 */
router.put('/:id', carFiles, processImages, auth, updateCar);

/**
 * @swagger
 * /api/cars/{id}:
 *  delete:
 *    summary: Delete owned car
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema:
 *          type: string
 *    responses:
 *      '200':
 *        description: Car deleted
 */
router.delete('/:id', auth, deleteCar);

/**
 * @swagger
 * /api/cars/{id}/verify:
 *  post:
 *    summary: Set a car's verified, flagged and/or premiumVerified state (admin / super_admin only)
 *    description: |
 *      Body must include at least one of "verified", "flagged", "premiumVerified".
 *      "verified": "verified"  → verified=verified, flagged=false
 *      "verified": "unverified" → verified=unverified, flagged unchanged
 *      "verified": "flagged"   → verified=unverified, flagged=true
 *      "flagged": true|false   → sets flagged only, leaves verified alone
 *      "premiumVerified": true|false → sets the premium badge independently
 *      Any combination of the three keys can be sent together.
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema:
 *          type: string
 *    requestBody:
 *      required: true
 *      content:
 *        application/json:
 *          schema:
 *            type: object
 *            properties:
 *              verified:
 *                type: string
 *                enum: [verified, unverified, flagged]
 *              flagged:
 *                type: boolean
 *              premiumVerified:
 *                type: boolean
 *    responses:
 *      '200':
 *        description: Verification state set
 *      '400':
 *        description: Missing or invalid value
 *      '403':
 *        description: Insufficient permissions
 *      '404':
 *        description: Car not found
 */
/**
 * @swagger
 * /api/cars/verify-all:
 *  post:
 *    summary: |
 *      [TEMPORARY — testing only, no auth] Bulk-verify every car in the database.
 *      Sets verified='verified' and flagged=false on all cars.
 *      Remove this endpoint before going live.
 *    tags: [Cars]
 *    responses:
 *      '200':
 *        description: All cars marked verified
 */
// Registered before /:id/verify so the literal path always wins.
router.post('/verify-all', verifyAllCars);

/**
 * @swagger
 * /api/cars/promote-phone/{phone}:
 *  post:
 *    summary: |
 *      [One-off] Marks every car owned by the user with this phone as premiumVerified=true.
 *      Idempotent. No auth (dev helper).
 *    tags: [Cars]
 *    parameters:
 *      - in: path
 *        name: phone
 *        required: true
 *        schema: { type: string }
 *    responses:
 *      '200':
 *        description: Cars promoted
 *      '404':
 *        description: No user with that phone
 */
router.post('/promote-phone/:phone', promotePhoneCars);

router.post('/:id/verify', auth, requireRole('admin', 'super_admin'), setCarVerification);

/**
 * @swagger
 * /api/cars/{id}/premium:
 *  post:
 *    summary: |
 *      Set or unset a car's premiumVerified badge (admin / super_admin only).
 *      Same endpoint flips both ways via the body.
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: id
 *        required: true
 *        schema: { type: string }
 *    requestBody:
 *      required: true
 *      content:
 *        application/json:
 *          schema:
 *            type: object
 *            required: [premiumVerified]
 *            properties:
 *              premiumVerified: { type: boolean }
 *    responses:
 *      '200':
 *        description: premiumVerified set
 *      '400':
 *        description: Missing or invalid premiumVerified value
 *      '403':
 *        description: Insufficient permissions
 *      '404':
 *        description: Car not found
 */
router.post('/:id/premium', auth, requireRole('admin', 'super_admin'), setCarPremium);

/**
 * @swagger
 * /api/cars/user/{userId}/sale:
 *  get:
 *    summary: List user's cars for sale (supports filtering)
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: userId
 *        required: true
 *        schema:
 *          type: string
 *      - in: query
 *        name: make
 *        schema: { type: string }
 *        description: Case-insensitive partial match (e.g. "bmw" matches "BMW")
 *      - in: query
 *        name: model
 *        schema: { type: string }
 *      - in: query
 *        name: year
 *        schema: { type: number }
 *      - in: query
 *        name: yearMin
 *        schema: { type: number }
 *      - in: query
 *        name: yearMax
 *        schema: { type: number }
 *      - in: query
 *        name: priceMin
 *        schema: { type: number }
 *      - in: query
 *        name: priceMax
 *        schema: { type: number }
 *      - in: query
 *        name: q
 *        schema: { type: string }
 *        description: Free-text search across make, model, description
 *      - in: query
 *        name: page
 *        schema:
 *          type: number
 *          default: 1
 *      - in: query
 *        name: limit
 *        schema:
 *          type: number
 *          default: 10
 *    responses:
 *      '200':
 *        description: User's sale cars
 */
router.get('/user/:userId/sale', auth, getUserSaleCars);

/**
 * @swagger
 * /api/cars/user/{userId}/rent:
 *  get:
 *    summary: List user's cars for rent (supports filtering)
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: path
 *        name: userId
 *        required: true
 *        schema:
 *          type: string
 *      - in: query
 *        name: make
 *        schema: { type: string }
 *      - in: query
 *        name: model
 *        schema: { type: string }
 *      - in: query
 *        name: year
 *        schema: { type: number }
 *      - in: query
 *        name: yearMin
 *        schema: { type: number }
 *      - in: query
 *        name: yearMax
 *        schema: { type: number }
 *      - in: query
 *        name: priceMin
 *        schema: { type: number }
 *      - in: query
 *        name: priceMax
 *        schema: { type: number }
 *      - in: query
 *        name: q
 *        schema: { type: string }
 *        description: Free-text search across make, model, description
 *      - in: query
 *        name: page
 *        schema:
 *          type: number
 *          default: 1
 *      - in: query
 *        name: limit
 *        schema:
 *          type: number
 *          default: 10
 *    responses:
 *      '200':
 *        description: User's rent cars
 */
router.get('/user/:userId/rent', auth, getUserRentCars);

/**
 * @swagger
 * /api/cars/available:
 *  get:
 *    summary: List available cars (for sale/rent) with filtering
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: query
 *        name: status
 *        schema:
 *          type: string
 *          example: available
 *      - in: query
 *        name: forSale
 *        schema:
 *          type: boolean
 *      - in: query
 *        name: forRent
 *        schema:
 *          type: boolean
 *      - in: query
 *        name: make
 *        schema: { type: string }
 *        description: Case-insensitive partial match (e.g. "bmw" matches "BMW")
 *      - in: query
 *        name: model
 *        schema: { type: string }
 *      - in: query
 *        name: year
 *        schema: { type: number }
 *      - in: query
 *        name: yearMin
 *        schema: { type: number }
 *      - in: query
 *        name: yearMax
 *        schema: { type: number }
 *      - in: query
 *        name: priceMin
 *        schema: { type: number }
 *      - in: query
 *        name: priceMax
 *        schema: { type: number }
 *      - in: query
 *        name: q
 *        schema: { type: string }
 *        description: Free-text search across make, model, description
 *      - in: query
 *        name: page
 *        schema:
 *          type: number
 *          default: 1
 *      - in: query
 *        name: limit
 *        schema:
 *          type: number
 *          default: 10
 *    responses:
 *      '200':
 *        description: List of available cars
 */
router.get('/available', getAvailableCars);

/**
 * @swagger
 * /api/cars/search:
 *  get:
 *    summary: Search cars (text + faceted filters, returns facet counts for dropdown UIs)
 *    description: >
 *      Returns matching cars plus a `facets` object listing distinct makes, models and years
 *      present in the result set. Use `q` for free-text search (e.g. "toyota"), and
 *      `make`/`model` (comma-separated for multi-select) for dropdown-driven narrowing.
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: query
 *        name: q
 *        schema: { type: string }
 *        description: Free-text — matches make, model or description (case-insensitive partial)
 *      - in: query
 *        name: make
 *        schema: { type: string }
 *        description: Exact make(s). Comma-separate for multi-select, e.g. "Toyota,Honda"
 *      - in: query
 *        name: model
 *        schema: { type: string }
 *        description: Exact model(s). Comma-separated supported.
 *      - in: query
 *        name: status
 *        schema: { type: string }
 *        description: Comma-separated list, e.g. "available,rented"
 *      - in: query
 *        name: forSale
 *        schema: { type: boolean }
 *      - in: query
 *        name: forRent
 *        schema: { type: boolean }
 *      - in: query
 *        name: yearMin
 *        schema: { type: number }
 *      - in: query
 *        name: yearMax
 *        schema: { type: number }
 *      - in: query
 *        name: priceMin
 *        schema: { type: number }
 *      - in: query
 *        name: priceMax
 *        schema: { type: number }
 *      - in: query
 *        name: sort
 *        schema:
 *          type: string
 *          enum: [recent, priceAsc, priceDesc, yearAsc, yearDesc]
 *          default: recent
 *      - in: query
 *        name: page
 *        schema: { type: number, default: 1 }
 *      - in: query
 *        name: limit
 *        schema: { type: number, default: 20 }
 *    responses:
 *      '200':
 *        description: |
 *          Shape: { success, data: Car[], facets: { makes: [{make, count}], models: [{make, model, count}], years: [{year, count}] }, pagination }
 */
router.get('/search', searchCars);

/**
 * @swagger
 * /api/cars/home:
 *  get:
 *    summary: Cars for the home page (premiumVerified=true, available only)
 *    description: |
 *      Curated listings. Only premium-verified cars surface here. Supports the
 *      same filter params as /search (make, model, year, price ranges, q).
 *    tags: [Cars]
 *    parameters:
 *      - in: query
 *        name: page
 *        schema: { type: number, default: 1 }
 *      - in: query
 *        name: limit
 *        schema: { type: number, default: 10 }
 *    responses:
 *      '200':
 *        description: Premium car list
 */
router.get('/home', getHomeCars);

/**
 * @swagger
 * /api/cars/marketplace:
 *  get:
 *    summary: Cars for the marketplace (premiumVerified=false, available only)
 *    description: |
 *      The general marketplace listing. Excludes premium-verified cars,
 *      which live in /home. Supports the same filter params as /search.
 *    tags: [Cars]
 *    parameters:
 *      - in: query
 *        name: page
 *        schema: { type: number, default: 1 }
 *      - in: query
 *        name: limit
 *        schema: { type: number, default: 10 }
 *    responses:
 *      '200':
 *        description: Marketplace car list
 */
router.get('/marketplace', getMarketplaceCars);

/**
 * @swagger
 * /api/cars/feed:
 *  get:
 *    summary: Personalized car feed for the authenticated user
 *    description: |
 *      Scores candidates against the caller's wishlist + booking history,
 *      with a random tiebreaker so the order shuffles each call. Cars the
 *      caller already owns or wishlisted are excluded. Premium-verified
 *      cars get a small bonus. Returns the user's signals alongside the
 *      results so the UI can show "Because you wishlisted BMW" badges if
 *      desired.
 *    tags: [Cars]
 *    security:
 *      - bearerAuth: []
 *    parameters:
 *      - in: query
 *        name: page
 *        schema: { type: number, default: 1 }
 *      - in: query
 *        name: limit
 *        schema: { type: number, default: 10 }
 *    responses:
 *      '200':
 *        description: |
 *          { data: Car[], pagination, signals: { wishlistCount, bookingCount, likedMakes } }
 */
router.get('/feed', auth, getCarFeed);

// Keep the parameter route after fixed paths so it cannot shadow them.
router.get('/:id', optionalAuth, getCarById);

module.exports = router;
