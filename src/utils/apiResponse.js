export const sendSuccess = (
  res,
  { statusCode = 200, message = "Success", data = undefined, ...extra } = {}
) => {
  const payload = {
    success: true,
    message,
    ...extra,
  };

  if (data !== undefined) {
    payload.data = data;
  }

  return res.status(statusCode).json(payload);
};
