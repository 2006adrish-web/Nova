const mongoose = require("mongoose");
const env = require("./env");

async function connectDatabase() {
  if (!env.mongoUri) {
    throw new Error("MONGODB_URI is missing. Add it to backend/.env before starting Nova.");
  }

  mongoose.set("strictQuery", true);
  await mongoose.connect(env.mongoUri);
}

module.exports = connectDatabase;
