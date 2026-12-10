export interface RechargeInputs {
  specificYield: number;
  netRiseM: number;
  apportionmentPct: number;
  areaInfluenceM2: number;
}

export interface RechargeVolumes {
  apportionedRiseM: number;
  storageChangeM3: number;
  litres: number;
  millionLitres: number;
}

export function apportionedRiseM(netRiseM: number, apportionmentPct: number): number {
  if (!Number.isFinite(netRiseM) || !Number.isFinite(apportionmentPct)) return 0;
  return (netRiseM * apportionmentPct) / 100;
}

export function calculateStorageChangeM3(inputs: RechargeInputs): number | null {
  const { specificYield, netRiseM, apportionmentPct, areaInfluenceM2 } = inputs;
  if (
    !Number.isFinite(specificYield) ||
    !Number.isFinite(netRiseM) ||
    !Number.isFinite(apportionmentPct) ||
    !Number.isFinite(areaInfluenceM2)
  ) {
    return null;
  }
  if (specificYield <= 0 || specificYield > 1) return null;
  if (apportionmentPct < 0 || apportionmentPct > 100) return null;
  if (areaInfluenceM2 <= 0) return null;
  // A negative net rise is a water-level decline; the same storage-change
  // equation applies and the result is reported as a negative storage change.
  return specificYield * apportionedRiseM(netRiseM, apportionmentPct) * areaInfluenceM2;
}

export function calculateRechargeVolumes(inputs: RechargeInputs): RechargeVolumes | null {
  const storageChangeM3 = calculateStorageChangeM3(inputs);
  if (storageChangeM3 === null) return null;
  const litres = storageChangeM3 * 1000;
  return {
    apportionedRiseM: apportionedRiseM(inputs.netRiseM, inputs.apportionmentPct),
    storageChangeM3,
    litres,
    millionLitres: litres / 1_000_000,
  };
}
