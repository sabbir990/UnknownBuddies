// Static content: icebreakers, emoji tray, stickers, Bangla movie/drama GIF clips.

export const ICEBREAKERS: Record<string, string[]> = {
  "help-exchange": ["Hi! What exactly are you stuck on?", "Tell me the problem in one line — let's solve it.", "What have you tried so far?"],
  "study-together": ["What are you studying this session?", "25 minutes focus, then check in?", "Which chapter are you on?"],
  "skill-swap": ["What do you want to learn first?", "I can teach you the basics — where should we start?", "What's your current level?"],
  "mock-interview": ["Tell me about yourself in 60 seconds.", "Why should we hire you?", "Describe a hard problem you solved."],
  "newcomer-buddy": ["Welcome! What feels most confusing so far?", "Where did you move from?", "What do you need first — place, people, or routine?"],
  "ask-a-local": ["Hi! What do you want to know about this place?", "Best food spot near you?", "How do locals actually get around here?"],
  "kindness-wall": ["You are doing better than you think. 💛", "One small win today counts.", "Hard days pass. Be gentle with yourself."],
};

export const WOULD_YOU_RATHER = [
  "Would you rather travel by train at night or by boat at dawn?",
  "Would you rather always have perfect weather or perfect traffic?",
  "Would you rather read minds or speak every language?",
];

export const EMOJIS = [
  "😀","😂","🤣","🥰","😎","🤔","😴","🥳","😭","😱","🙄","😏",
  "🔥","❤️","👍","👏","🙏","🎉","🌙","☕","🍵","🏏","🎵","📚",
  "💻","🌧️","✨","🤝","👋","💯","🫡","🤯","🥹","😅","🫶","💛",
];

export interface StickerCard { id: string; emoji: string; label: string; anim: string }
export const STICKERS: StickerCard[] = [
  { id: "tea-time", emoji: "🍵", label: "Tea time", anim: "anim-float" },
  { id: "cricket", emoji: "🏏", label: "Match day", anim: "anim-shake" },
  { id: "study", emoji: "📚", label: "Study mode", anim: "anim-pulse" },
  { id: "music", emoji: "🎧", label: "Music on", anim: "anim-bounce" },
  { id: "rain", emoji: "🌧️", label: "Rainy day", anim: "anim-float" },
  { id: "buddy", emoji: "🤝", label: "Buddy", anim: "anim-pulse" },
  { id: "food-feast", emoji: "🍛", label: "Food feast!", anim: "anim-bounce" },
  { id: "jam", emoji: "🚗", label: "Traffic jam", anim: "anim-shake" },
];

/**
 * Real Bangla movie/drama reaction GIF clips, served by Tenor's media CDN
 * (GifGari uploads). Each URL was verified to return image/gif with a
 * cross-origin referer on 2026-12-18. For a public launch, move to the
 * official Tenor/GIPHY API so clips are licensed and searchable at scale.
 */
export interface BanglaGif {
  id: string;
  url: string;
  caption: string;      // dialogue / reaction caption shown under the clip
  tag: "নাটক" | "সিনেমা";
  search: string;       // extra search keywords (actor/show/transliteration)
}
export const BANGLA_GIFS: BanglaGif[] = [
  { id: "mosharraf-laugh", url: "https://media1.tenor.com/m/CqO-LEDmlLsAAAAC/mosharraf-karim-laughing.gif", caption: "হাসতে হাসতে শেষ!", tag: "নাটক", search: "mosharraf karim laughing hasi" },
  { id: "bolsilam-bondhu", url: "https://media1.tenor.com/m/ADFmskpnPkEAAAAC/bolsilam-bondhu.gif", caption: "বলছিলাম বন্ধু…", tag: "নাটক", search: "mosharraf karim bolsilam bondhu" },
  { id: "aj-robibar-ami", url: "https://media1.tenor.com/m/Sw1swRIBCrkAAAAC/aj-robibar-btv-natok.gif", caption: "আমি?", tag: "নাটক", search: "aj robibar aaj robibar ami" },
  { id: "aj-robibar-2", url: "https://media1.tenor.com/m/zftMYl_dYpsAAAAC/aj-robibar-bangla-natok.gif", caption: "আজ রবিবার", tag: "নাটক", search: "aj robibar zahid hasan" },
  { id: "aj-robibar-3", url: "https://media1.tenor.com/m/4SRZCPu4trIAAAAC/aj-robibar-bangla-gif.gif", caption: "আমি বেশি কথা বলছি?", tag: "নাটক", search: "aj robibar anis zahid hasan" },
  { id: "shotti-naki", url: "https://media1.tenor.com/m/huEzerLPRpQAAAAC/gifgari-bangla.gif", caption: "সত্যি নাকি?", tag: "নাটক", search: "zahid hasan shotti naki really" },
  { id: "gifgari-natok-1", url: "https://media1.tenor.com/m/sEbvnhGqVaIAAAAC/gifgari-bangla-natok.gif", caption: "কি কস?!", tag: "নাটক", search: "bangla natok reaction ki kos" },
  { id: "gifgari-natok-2", url: "https://media1.tenor.com/m/eu--C7nwdqYAAAAC/gifgari-bangla.gif", caption: "আরে ভাই!", tag: "নাটক", search: "bangla natok are bhai" },
  { id: "tara-tin-jon", url: "https://media1.tenor.com/m/t5dfPRBeMjYAAAAC/bangla-natok-tara-tin-jon.gif", caption: "ব্যাপারটা কি!", tag: "নাটক", search: "tara tin jon faruk ahmed" },
  { id: "thappor", url: "https://media1.tenor.com/m/7SwWjRXzQGEAAAAC/bangla-gifgari.gif", caption: "থাপ্পড় দিবো!", tag: "নাটক", search: "thappor mair dibo slap" },
  { id: "noshto-chele", url: "https://media1.tenor.com/m/BxnCTes9-f4AAAAC/bangla-gifgari.gif", caption: "নষ্ট ছেলে!", tag: "নাটক", search: "noshto chele" },
  { id: "dipjol-villain", url: "https://media1.tenor.com/m/RoR6cV8aaDYAAAAC/dipjol-gifgari-villain.gif", caption: "এইবার পাইসি হাতে!", tag: "সিনেমা", search: "dipjol villain bangla cinema" },
  { id: "bangla-cinema-1", url: "https://media1.tenor.com/m/ry-k7oOKOX0AAAAC/gifgari-bangla-cinema.gif", caption: "মাথা নষ্ট!", tag: "সিনেমা", search: "bangla cinema matha noshto" },
  { id: "bideshi-cinema", url: "https://media1.tenor.com/m/Ofiee1oGjlMAAAAC/bideshi-bangla-cinema.gif", caption: "ও! আচ্ছা..", tag: "সিনেমা", search: "shakib khan bideshi bangla cinema" },
  { id: "mane-ki", url: "https://media1.tenor.com/m/QywJrSjjthQAAAAC/bangla-cinema-deshi-gif.gif", caption: "মানে কি?!", tag: "সিনেমা", search: "mane ki bangla cinema deshi" },
  { id: "jumbo-villain", url: "https://media1.tenor.com/m/_2zTHv1hjEQAAAAC/bangla-cinema-jumbo.gif", caption: "জোস হইছে!", tag: "সিনেমা", search: "jumbo villain bangla cinema" },
  { id: "aynabaji", url: "https://media1.tenor.com/m/t0OOYF2BWL4AAAAC/aynabaji-bangladesh.gif", caption: "আয়নাবাজি", tag: "সিনেমা", search: "aynabaji chanchal chowdhury" },
  { id: "chanchal-mili", url: "https://media1.tenor.com/m/Mid5jF3bw5oAAAAC/chanchal-chowdhury-farhana-mili.gif", caption: "কেমনে কি!", tag: "নাটক", search: "chanchal chowdhury farhana mili kemne ki" },
];

/** Validate a Google Meet link. Only meet.google.com/<code> is accepted. */
export function parseMeetLink(raw: string): string | null {
  const text = raw.trim();
  const m = text.match(/^(?:https?:\/\/)?meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:[?#]\S*)?$/i);
  if (!m) return null;
  return `https://meet.google.com/${m[1].toLowerCase()}`;
}
