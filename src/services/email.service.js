import nodemailer from "nodemailer";
import env, { isEmailConfigured } from "../config/env.js";

let transporter = null;

const getTransporter = () => {
  if (!isEmailConfigured()) {
    throw new Error("Email service credentials are not configured.");
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: env.emailUser,
        pass: env.emailPassword,
      },
    });
  }

  return transporter;
};

export const sendEmail = async ({ to, subject, html }) => {
  const mailer = getTransporter();
  await mailer.sendMail({
    from: `"Cartify" <${env.emailUser}>`,
    to,
    subject,
    html,
  });
};
