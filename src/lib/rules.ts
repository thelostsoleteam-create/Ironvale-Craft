export interface ServerRule {
  id: string;
  number: string;
  category: 'Gameplay' | 'Community' | 'Claims & Economy' | 'Security';
  title: string;
  summary: string;
  clauses: string[];
}

export const SERVER_RULES: ServerRule[] = [
  {
    id: 'fair-play',
    number: '01.',
    category: 'Gameplay',
    title: 'Fair Play & Zero Modified Client Advantage',
    summary: 'All players compete on unmodified survival mechanics without unfair automation or visual exploits.',
    clauses: [
      'Hack clients, x-ray resource packs, killaura, fly, baritone auto-mining, and automated AFK fishing scripts are strictly prohibited.',
      'Performance and cosmetic mods (Sodium, Iris, OptiFine, Litematica blueprint overlay without easy-place) are permitted.',
      'Exploiting chunk duplication, piston bedrock breaking beyond approved Nether roof transit, or economy bugs must be reported immediately.',
    ],
  },
  {
    id: 'community-conduct',
    number: '02.',
    category: 'Community',
    title: 'Respectful Chat & Community Conduct',
    summary: 'Keep in-game chat, voice channels, and the community forum welcoming for builders of all ages.',
    clauses: [
      'Harassment, hate speech, doxxing, real-world threats, or impersonation of staff members results in immediate permanent removal.',
      'Avoid excessive spam, unsolicited server advertising, or disruptive flooding in public chat and forum threads.',
      'Ban appeals and player reports must be submitted respectfully through the Community Forum without public witch-hunting.',
    ],
  },
  {
    id: 'griefing-claims',
    number: '03.',
    category: 'Claims & Economy',
    title: 'Territory Claims, Raiding & Griefing Policy',
    summary: 'Respect claimed towns and preserved landscapes across the Overworld, Nether, and End.',
    clauses: [
      'Destroying, altering, or stealing from any claimed settlement or clearly marked player build is strictly forbidden, even if unlocked.',
      'Do not build lag machines, unthrottled entity cramming farms, or massive lava casts near Spawn or neighboring town borders.',
      'Keep a respectful 150-block buffer from existing settlements unless the town mayor grants written permission.',
    ],
  },
  {
    id: 'economy-trading',
    number: '04.',
    category: 'Claims & Economy',
    title: 'Honest Trading & Player Economy',
    summary: 'All item trades, guild contracts, and Spawn Plaza shop agreements must be honored.',
    clauses: [
      'Trade scamming, misleading shulker naming, or failing to deliver contracted building materials is grounds for restitution and suspension.',
      'Real-money trading (RMT) of in-game items, diamonds, ranks, or accounts is strictly prohibited.',
    ],
  },
  {
    id: 'account-ip-security',
    number: '05.',
    category: 'Security',
    title: 'Account Ownership & 100-IP Monthly Login Protection',
    summary: 'Every platform account belongs to one individual player and is protected by automatic monthly multi-IP tracking.',
    clauses: [
      'Your IP address is noted at registration and verified on every platform login to protect your profile and game link.',
      'You may sign in from up to 100 unique IP addresses per month (rolling 30 days). Exceeding 100 unique IPs in a month automatically suspends the account to prevent credential sharing or unauthorized access.',
      'Never share your platform password or OTP reset codes with anyone, including individuals claiming to be staff.',
    ],
  },
  {
    id: 'application-review',
    number: '06.',
    category: 'Community',
    title: 'Membership Application & Staff Decisions',
    summary: 'New registrations undergo manual review to maintain a high-trust survival community.',
    clauses: [
      'Provide truthful details (Full Name, Minecraft Game Username, Age, and Country) when applying on the platform.',
      'Applications are reviewed by our moderation team within 1–3 working days, and status updates are sent to your registered email.',
    ],
  },
];
