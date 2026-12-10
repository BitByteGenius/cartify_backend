import { isNonEmptyString } from "./validate.js";

const REQUIRED_ADDRESS_FIELDS = [
  ["name", "Name"],
  ["phoneNumber", "Phone number"],
  ["street", "Street"],
  ["city", "City"],
  ["state", "State"],
  ["country", "Country"],
  ["postalCode", "Postal code"],
];

export const UPDATABLE_ADDRESS_FIELDS = [
  "name",
  "phoneNumber",
  "street",
  "city",
  "state",
  "country",
  "postalCode",
  "selectedAddress",
];

export const validateCreateAddress = (req) => {
  const body = req.body || {};
  const errors = [];

  for (const [key, label] of REQUIRED_ADDRESS_FIELDS) {
    if (!isNonEmptyString(body[key])) {
      errors.push(`${label} is required`);
    }
  }

  return errors;
};

export const validateUpdateAddress = (req) => {
  const body = req.body || {};
  const hasAnyAllowedField = UPDATABLE_ADDRESS_FIELDS.some(
    (field) => body[field] !== undefined
  );

  if (!hasAnyAllowedField) {
    return ["At least one valid address field must be provided"];
  }

  return [];
};
