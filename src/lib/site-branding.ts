// Change this single setting to restore the original branding.
export const SITE_MODE: "misinformation-examination" | "the-cave" = "the-cave";

const BRANDING = {
  "misinformation-examination": {
    firstLine: "Misinformation",
    secondLine: "Examination",
  },
  "the-cave": {
    firstLine: "The",
    secondLine: "Cave",
  },
};

export const SITE_BRANDING = BRANDING[SITE_MODE];
export const SITE_NAME = `${SITE_BRANDING.firstLine} ${SITE_BRANDING.secondLine}`;
