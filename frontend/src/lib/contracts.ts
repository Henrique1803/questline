import {
  campaignAbi as rawCampaignAbi,
  campaignFactoryAbi as rawFactoryAbi,
  mockArbitratorAbi,
  mockUsdcAbi,
  studioReputationAbi,
  backerNftAbi,
} from "@/generated";

// Token and arbitrator errors bubble up through campaign calls. Adding them to the ABI lets viem decode them.
const tokenErrors = mockUsdcAbi.filter((item) => item.type === "error");
const arbitratorErrors = mockArbitratorAbi.filter((item) => item.type === "error");

export const campaignAbi = [...rawCampaignAbi, ...tokenErrors, ...arbitratorErrors] as const;
export const campaignFactoryAbi = [...rawFactoryAbi, ...tokenErrors] as const;
export { mockArbitratorAbi, mockUsdcAbi, studioReputationAbi, backerNftAbi };
