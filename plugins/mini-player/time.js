/** Seconds as `3:07`, or `1:02:07`. */
export const clock = seconds => {
  const all = Math.max(0, Math.floor(seconds || 0));
  const parts = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  if (!parts[0]) parts.shift();
  return parts
    .map((part, i) => (i ? String(part).padStart(2, '0') : part))
    .join(':');
};
