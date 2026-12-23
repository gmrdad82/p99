const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

export const CAPS = Object.freeze({
  links: 200,
  seats: 200,
  bannersPerSpaceDay: 2000,
  bannersPerDay: 20000,
  bannersPerDeviceHour: 60,
  bannersPerCall: 25,
  bannerBytes: 256 * 1024,
  devicesPerPerson: 10,
  deviceChangesPerHour: 60,
  proofsPerPersonDay: 4,
  proofsPerTokenDay: 8,
  proofMinutes: 10,
  reservesPerIpDay: 5,
  confirmsPerHostHour: 6,
  callsPerSpaceDay: 500,
  pendingMailsPerEmailDay: 1,
  pendingMailsPerSpaceDay: 20,
  pendingMailsPerDay: 200,
  holdMs: 15 * MINUTE_MS,
  quietMs: 3 * DAY_MS,
  lapseMs: 30 * DAY_MS,
  proofMs: 2500,
  proofBytes: 1024,
  handleTries: 99,
});
