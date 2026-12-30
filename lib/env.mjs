// ALTSTAR_* settings, read by the rest of the code under their earlier COMPANION_* names, which still work. Import this first.
for (const [k, v] of Object.entries(process.env)) {
  if (k.startsWith("ALTSTAR_")) process.env["COMPANION_" + k.slice(8)] ??= v;
}
