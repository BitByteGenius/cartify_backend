const PROFILE_FIELD_ALIASES = {
  firstName: "firstName",
  FirstName: "firstName",
  lastName: "lastName",
  LastName: "lastName",
  username: "username",
  Username: "username",
  phoneNumber: "phoneNumber",
  PhoneNumber: "phoneNumber",
  profilePicture: "profilePicture",
  ProfilePicture: "profilePicture",
};

export const extractAllowedProfileUpdates = (body = {}) => {
  const updates = {};
  for (const [incomingKey, canonicalKey] of Object.entries(
    PROFILE_FIELD_ALIASES
  )) {
    if (body[incomingKey] !== undefined) {
      updates[canonicalKey] = body[incomingKey];
    }
  }
  return updates;
};

export const validateProfileUpdate = (req) => {
  const updates = extractAllowedProfileUpdates(req.body || {});
  if (Object.keys(updates).length === 0) {
    return ["At least one updatable profile field is required"];
  }
  if (
    updates.username !== undefined &&
    String(updates.username).trim().length < 3
  ) {
    return ["Username must be at least 3 characters"];
  }
  return [];
};
