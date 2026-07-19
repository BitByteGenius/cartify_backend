import User from "../models/user.model.js";
import generateToken from "../utils/generateToken.js";
import {
  generateRandomToken,
  hashToken,
} from "../utils/generateRandomToken.js";

import { sendEmail } from "../services/email.service.js";

// REGISTER USER
export const registerUser = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      username,
      email,
      password,
      phoneNumber,
    } = req.body;

    if (
      !firstName ||
      !lastName ||
      !username ||
      !email ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "All required fields must be provided",
      });
    }

    const existingUser = await User.findOne({
      $or: [
        { email: email.toLowerCase() },
        { username: username.toLowerCase() },
      ],
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message:
          "Email or username already exists",
      });
    }

    

    const user = await User.create({
      firstName,
      lastName,
      username,
      email,
      password,
      phoneNumber,
    });

    const {
      rawToken,
      hashedToken,
    } = generateRandomToken();

    user.emailVerificationToken =
      hashedToken;

    user.emailVerificationExpires =
      Date.now() + 10 * 60 * 1000;

    await user.save();

    // const verificationUrl =
    //   `${process.env.FRONTEND_URL}/verify-email?token=${rawToken}`;

    const verificationUrl =
  `${process.env.BASE_URL}/api/auth/verify-email?token=${rawToken}`;

    await sendEmail({
      to: user.email,

      subject:
        "Verify your Cartify account",

      html: `
        <h2>Welcome to Cartify</h2>

        <p>Hello ${user.firstName},</p>

        <p>
          Please verify your email address
          by clicking the link below.
        </p>

        <a href="${verificationUrl}">
          Verify Email
        </a>

        <p>
          This link expires in 10 minutes.
        </p>
      `,
    });

    // return res.status(201).json({
    //   success: true,

    //   message:
    //     "Registration successful. Verification email sent.",

    //   user: {
    //     id: user._id,
    //     firstName: user.firstName,
    //     lastName: user.lastName,
    //     username: user.username,
    //     email: user.email,
    //   },
    // });
    const token = generateToken(user._id);

return res.status(201).json({
    success: true,
    message: "Registration successful. Verification email sent.",

    data: {
        token,

        user: {
            id: user._id,
            firstName: user.firstName,
            lastName: user.lastName,
            username: user.username,
            email: user.email,
            phoneNumber: user.phoneNumber,
            profilePicture: user.profilePicture,
            addresses: user.addresses,
            role: user.role,
            isEmailVerified: user.isEmailVerified,
        }
    }
});



  } catch (error) {
    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Registration failed",
      error: error.message,
    });
  }
};


// LOGIN USER
export const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate request
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required",
      });
    }

    // Find user (password is hidden by default)
    const user = await User.findOne({
      email: email.toLowerCase().trim(),
    }).select("+password");

    // Check if user exists
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Check if account is active
    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Your account has been deactivated",
      });
    }

    // Check if email is verified
    if (!user.isEmailVerified) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email before logging in.",
      });
    }

    // Verify password
    const isPasswordCorrect = await user.comparePassword(password);

    if (!isPasswordCorrect) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Generate JWT
    const token = generateToken(user._id);

    // Return success response
    return res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        token,
        user: {
          id: user._id,
          firstName: user.firstName,
          lastName: user.lastName,
          username: user.username,
          email: user.email,
          phoneNumber: user.phoneNumber,
          profilePicture: user.profilePicture,
          addresses: user.addresses,
          role: user.role,
          isEmailVerified: user.isEmailVerified,
        },
      },
    });
  } catch (error) {
    console.error("Login Error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};


// Get Current User Profile

export const getProfile = async (req, res) => {
  try {
    const user = req.user;

   return res.status(200).json({
    success: true,

    data: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        email: user.email,
        phoneNumber: user.phoneNumber,
        profilePicture: user.profilePicture,
        addresses: user.addresses,
        role: user.role,
    }
});

  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

//Verify Email API

export const verifyEmail = async (
  req,
  res
) => {
  try {
    const { token } = req.query;

    if (!token) {
      return res.status(400).json({
        success: false,
        message:
          "Verification token is required",
      });
    }

    const hashedToken =
      hashToken(token);

    const user = await User.findOne({
      emailVerificationToken:
        hashedToken,

      emailVerificationExpires: {
        $gt: Date.now(),
      },
    }).select(
      "+emailVerificationToken +emailVerificationExpires"
    );

    if (!user) {
      return res.status(400).json({
        success: false,
        message:
          "Invalid or expired verification token",
      });
    }

    user.isEmailVerified = true;

    user.emailVerificationToken =
      undefined;

    user.emailVerificationExpires =
      undefined;

    await user.save();

    return res.status(200).json({
      success: true,
      message:
        "Email verified successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message:
        "Email verification failed",
    });
  }
};

// Resend Verification Email
export const resendVerificationEmail =
  async (req, res) => {
    try {
      const { email } = req.body;

      const user = await User.findOne({
        email: email.toLowerCase(),
      });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found",
        });
      }

      if (user.isEmailVerified) {
        return res.status(400).json({
          success: false,
          message:
            "Email is already verified",
        });
      }

      const {
        rawToken,
        hashedToken,
      } = generateRandomToken();

      user.emailVerificationToken =
        hashedToken;

      user.emailVerificationExpires =
        Date.now() + 10 * 60 * 1000;

      await user.save();

      // const verificationUrl =
      //   `${process.env.FRONTEND_URL}/verify-email?token=${rawToken}`;
      const verificationUrl =
      `${process.env.BASE_URL}/api/auth/verify-email?token=${rawToken}`;

      await sendEmail({
        to: user.email,

        subject:
          "Verify your Cartify account",

        html: `
          <h2>Email Verification</h2>

          <p>
            Click below to verify your email.
          </p>

          <a href="${verificationUrl}">
            Verify Email
          </a>
        `,
      });

      return res.status(200).json({
        success: true,
        message:
          "Verification email sent",
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message:
          "Unable to resend verification email",
      });
    }
  };

  //Forgot Password

  export const forgotPassword =
  async (req, res) => {
    try {
      const { email } = req.body;

      const user = await User.findOne({
        email: email.toLowerCase(),
      });

      // Avoid revealing whether an account exists
      if (!user) {
        return res.status(200).json({
          success: true,
          message:
            "If an account exists, a reset email has been sent",
        });
      }

      const {
        rawToken,
        hashedToken,
      } = generateRandomToken();

      user.passwordResetToken =
        hashedToken;

      user.passwordResetExpires =
        Date.now() + 10 * 60 * 1000;

      await user.save();

      const resetUrl =
        `${process.env.FRONTEND_URL}/reset-password?token=${rawToken}`;

      await sendEmail({
        to: user.email,

        subject:
          "Reset your Cartify password",

        html: `
          <h2>Password Reset</h2>

          <p>
            Click below to reset your password.
          </p>

          <a href="${resetUrl}">
            Reset Password
          </a>

          <p>
            This link expires in 10 minutes.
          </p>
        `,
      });

      return res.status(200).json({
        success: true,
        message:
          "If an account exists, a reset email has been sent",
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message:
          "Unable to process password reset",
      });
    }
  };

  // Reset Password
  export const resetPassword =
  async (req, res) => {
    try {
      const { token } = req.params;

      const { password } = req.body;

      if (!password || password.length < 6) {
        return res.status(400).json({
          success: false,
          message:
            "Password must be at least 6 characters",
        });
      }

      const hashedToken =
        hashToken(token);

      const user = await User.findOne({
        passwordResetToken:
          hashedToken,

        passwordResetExpires: {
          $gt: Date.now(),
        },
      }).select(
        "+passwordResetToken +passwordResetExpires"
      );

      if (!user) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid or expired reset token",
        });
      }

      user.password = password;

      user.passwordResetToken =
        undefined;

      user.passwordResetExpires =
        undefined;

      await user.save();

      return res.status(200).json({
        success: true,
        message:
          "Password reset successfully",
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message:
          "Password reset failed",
      });
    }
  };

//Verification Status

export const verificationStatus = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        res.status(200).json({
            success: true,
            verified: user.isEmailVerified
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};