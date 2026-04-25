const { v2: cloudinary } = require("cloudinary");
const env = require("./env");

cloudinary.config({
  cloud_name: env.cloudinary.cloudName,
  api_key: env.cloudinary.apiKey,
  api_secret: env.cloudinary.apiSecret,
  secure: true
});

function ensureCloudinaryConfig() {
  if (!env.cloudinary.cloudName || !env.cloudinary.apiKey || !env.cloudinary.apiSecret) {
    throw new Error("Cloudinary credentials are missing. Add them to backend/.env.");
  }
}

module.exports = {
  cloudinary,
  ensureCloudinaryConfig
};
