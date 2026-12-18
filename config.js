/*
 * ===================================================================
 *  SITE SETTINGS — this is the only file you need to edit.
 *  After editing, commit + push (or edit it right on GitHub.com)
 *  and the live site updates in about a minute.
 * ===================================================================
 */
window.SITE_CONFIG = {
  // Shown in the header and footer.
  siteName: "TickTally",
  tagline: "A free cash clock for paid online tasks",

  // GoatCounter analytics. Put just your site code here, e.g. "ticktally"
  // for https://ticktally.goatcounter.com. Leave "" to turn analytics off.
  goatcounterCode: "",

  // Where the "Contact" links on the About / Privacy pages point.
  contactUrl: "",

  // Defaults for brand-new visitors (they can change both on the page).
  defaultRate: 20,
  defaultCurrency: "$",

  // ---------------------------------------------------------------
  //  "Find AI trainer work" section.
  //  Add, remove or reorder entries. Each needs a name and a url;
  //  description and pay are optional. Remove every entry to hide
  //  the whole section.
  // ---------------------------------------------------------------
  referralDisclosure:
    "Some of these are referral links: if you sign up through one, I may earn a bonus at no cost to you. I only list platforms I know pay real people for real work.",

  referralLinks: [
    {
      name: "Example Platform",
      url: "https://example.com/?ref=REPLACE_ME",
      description: "Replace this entry with your own referral link.",
      pay: "$20–40/hr"
    }
  ]
};
