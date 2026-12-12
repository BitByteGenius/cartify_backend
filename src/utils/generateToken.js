import jwt from "jsonwebtoken";
import env from "../config/env.js";

const generateToken = (userId, extraClaims = {}) => {
  return jwt.sign({ id: userId, ...extraClaims }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
};

export default generateToken;
