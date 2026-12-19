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
  goatcounterCode: "ticktally",

  // Where the "Contact" links on the About / Privacy pages point.
  contactUrl: "https://github.com/ticktally/ticktally.github.io/issues",

  // Your Ko-fi (or Buy Me a Coffee) page, e.g. "https://ko-fi.com/ticktally".
  // Leave "" and the "buy me a coffee" part of the thank-you card is hidden.
  tipUrl: "https://ko-fi.com/ticktally",

  // Defaults for brand-new visitors (they can change both on the page).
  defaultRate: 20,
  defaultCurrency: "$",
  defaultPerTask: 2,   // starting pay when someone switches a timer to "/task"

  // Platforms offered on each timer. Visitors can change their own list in Settings.
  defaultPlatforms: ["DA", "HAI", "micro1", "Mercor"],

  // ---------------------------------------------------------------
  //  "Find AI trainer work" section.
  //  Add, remove or reorder entries. Each needs a name and a url;
  //  description and pay are optional. Remove every entry to hide
  //  the whole section.
  // ---------------------------------------------------------------
  referralDisclosure:
    "Full transparency: these are my referral links. If you sign up through one, I may get a bonus. It costs you nothing and helps keep TickTally free.",

  // Order = order on the page. Most beginner-friendly first.
  referralLinks: [
    {
      name: "DataAnnotation",
      url: "https://app.dataannotation.tech/referrals/join?token=A1x3M7xb_uYJdYA49nEm5vMwYMqfkIv0oNHd-WXH3t0",
      description: "Flexible remote work writing, rating and fact-checking AI chatbot responses. Starts with a free assessment.",
      pay: ""
    },
    {
      name: "Handshake AI",
      url: "https://joinhandshake.com/move-program/referral?referralCode=DC61D0&utm_source=referral",
      description: "Paid AI training projects for students, recent grads and subject-matter experts.",
      pay: ""
    },
    {
      name: "micro1",
      url: "https://refer.micro1.ai/referral/jobs?referralCode=92726915-c2b3-44c5-9409-d3b1a5ead0ce&utm_source=referral&utm_medium=share&utm_campaign=job_referral",
      description: "Remote AI training and expert roles. Apply with a short AI-led interview.",
      pay: ""
    },
    {
      name: "Mercor",
      url: "https://t.mercor.com/k66qX",
      description: "Contract AI training work for professionals and domain experts, matched to your background.",
      pay: ""
    },
    {
      name: "ixo talent",
      url: "https://ixotalent.com/apply?ref=7ZDh9qhmT8",
      description: "Remote AI training opportunities. One application to get started.",
      pay: ""
    }
  ]
};
