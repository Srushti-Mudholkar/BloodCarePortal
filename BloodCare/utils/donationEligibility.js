// Pure function: given a last donation date, how many days must the donor still wait?
// Returns 0 if they're eligible now.

export function daysUntilEligible(lastDonationDate, cooldownDays = 90) {
  if(!lastDonationDate) {
    return 0;
  }

  const daySince = (Date.now() - new Date(lastDonationDate))/(1000*60*60*24)
  const remainig = cooldownDays - daySince;
  return remainig > 0 ? Math.ceil(remainig) : 0;
}