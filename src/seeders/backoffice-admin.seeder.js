require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/user.model");

const ADMIN = {
    name: "Backoffice Admin",
    phone: "683884266",
    password: "parkease",
};

async function run() {
    if (!process.env.MONGO_URI) {
        throw new Error("MONGO_URI missing from .env");
    }

    await mongoose.connect(process.env.MONGO_URI);
    const password = await bcrypt.hash(ADMIN.password, 10);
    const user = await User.findOneAndUpdate(
        { phone: ADMIN.phone },
        {
            $set: { password, role: "super_admin", activeToken: null, loginOtp: null },
            $setOnInsert: { name: ADMIN.name },
        },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    console.log(`Backoffice super-admin is ready for phone ${user.phone}.`);
}

run()
    .catch((error) => {
        console.error("Could not set up the backoffice admin:", error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await mongoose.disconnect();
    });
