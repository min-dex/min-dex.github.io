// Use only a verified primary APP location. Never infer it from a client's
// CF-Ray, a replica, or the timezone of the worship calendar.
const regions = new Map([['HKG', 'aws:ap-east-1'], ['ICN', 'aws:ap-northeast-2']]);

function withPrimaryPlacement(config, colo) {
  if (colo === undefined) return config;
  if (!regions.has(colo)) throw Error('Unsupported D1 primary colo');
  if (config.placement !== undefined) throw Error('Review existing Worker placement first');
  return {...config, placement: {region: regions.get(colo)}};
}
module.exports = {withPrimaryPlacement};
