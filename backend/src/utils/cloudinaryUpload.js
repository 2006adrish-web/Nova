const { cloudinary, ensureCloudinaryConfig } = require("../config/cloudinary");

function uploadBuffer(file, folder) {
  ensureCloudinaryConfig();

  return new Promise((resolve, reject) => {
    const resourceType = file.mimetype.startsWith("video") ? "video" : "image";
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: resourceType
      },
      (error, result) => {
        if (error) {
          reject(error);
          return;
        }

        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          resourceType: result.resource_type
        });
      }
    );

    stream.end(file.buffer);
  });
}

async function destroyAsset(publicId, resourceType = "image") {
  if (!publicId) {
    return;
  }

  try {
    ensureCloudinaryConfig();
    await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType
    });
  } catch (error) {
    console.error("Cloudinary delete failed:", error.message);
  }
}

module.exports = {
  destroyAsset,
  uploadBuffer
};
