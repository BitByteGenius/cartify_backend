import User from "../models/user.model.js";
import { Readable } from "stream";
import cloudinary from "../config/cloudinary.js";


// ======================================================
// GET USER PROFILE
// Returns the logged-in user's information
// ======================================================
export const getUserProfile = async (req, res) => {
  try {
    // Find user and hide password
    const user = await User.findById(req.user.id).select("-password");

    // User not found
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    // Success response
    res.status(200).json({
      success: true,
      data: user,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};



// ======================================================
// UPDATE COMPLETE PROFILE
// Allows updating only specific fields
// ======================================================
export const updateProfile = async (req, res) => {
  try {

    // Fields allowed to be updated
    const allowedFields = [
      "firstName",
      "lastName",
      "username",
      "phoneNumber",
      "profilePicture",
    ];

    // Object containing only allowed updates
    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    // Update user
    const user = await User.findByIdAndUpdate(
      req.user.id,
      updates,
      {
        new: true,
        runValidators: true,
      }
    ).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      data: user,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};



// ======================================================
// UPDATE SINGLE FIELD
// Example:
// {
//   "firstName":"Rahul"
// }
//
// This endpoint is useful for updating one field
// without sending the complete profile.
// ======================================================
export const updateSingleField = async (req, res) => {
  try {

    // Fields that are allowed to be updated
    const allowedFields = [
      "firstName",
      "lastName",
      "username",
      "phoneNumber",
      "profilePicture",
    ];

    const updates = {};

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    const user = await User.findByIdAndUpdate(
      req.user.id,
      updates,
      {
        new: true,
        runValidators: true,
      }
    ).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    res.status(200).json({
      success: true,
      message: "Field updated successfully.",
      data: user,
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};



// ======================================================
// UPLOAD PROFILE IMAGE
//
// Upload image to Cloudinary
// Save Cloudinary URL in MongoDB
// ======================================================
// export const uploadProfileImage = async (req, res) => {
//   try {

//     // Check image exists
//     if (!req.file) {
//       return res.status(400).json({
//         success: false,
//         message: "Please upload an image.",
//       });
//     }

//     // Upload image to Cloudinary
//     const result = await cloudinary.uploader.upload(
//       `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`,
//       {
//         folder: "Users/Images/Profile",
//       }
//     );

//     // Save image URL in database
//     await User.findByIdAndUpdate(req.user.id, {
//       profilePicture: result.secure_url,
//     });

//     res.status(200).json({
//       success: true,
//       message: "Profile image uploaded successfully.",
//       imageUrl: result.secure_url,
//     });

//   } catch (error) {
//     res.status(500).json({
//       success: false,
//       message: error.message,
//     });
//   }
// };

export const uploadProfileImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload an image.",
      });
    }

    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    // Delete previous Cloudinary image
    if (user.profilePicturePublicId) {
      await cloudinary.uploader.destroy(user.profilePicturePublicId);
    }

    // Upload new image
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: "Users/Images/Profile",
          resource_type: "image",
        },
        (error, result) => {
          if (error) return reject(error);
          resolve(result);
        }
      );

      Readable.from(req.file.buffer).pipe(stream);
    });

    user.profilePicture = result.secure_url;
    user.profilePicturePublicId = result.public_id;

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Profile image uploaded successfully.",
      imageUrl: result.secure_url,
    });

  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};


// ======================================================
// DELETE ACCOUNT
//
// Permanently removes the logged-in user's account.
// ======================================================
export const deleteAccount = async (req, res) => {
  try {

    const user = await User.findByIdAndDelete(req.user.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    res.status(200).json({
      success: true,
      message: "Account deleted successfully.",
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};