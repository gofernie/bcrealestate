// intro-brief-v1: one description of a good hero intro, shared by every writer and the checker.
export const INTRO_MIN_WORDS = 40;
export const INTRO_BRIEF = "3-4 sentences, about 50-75 words, under the page title. Open with the most vivid specific thing the person said. Then build the picture with two or three more of their specifics: what sets it apart, what the homes or setting are like, what a buyer gets by choosing it. It must make sense to someone who has never heard of the place. No lists, no closing slogan. Only go shorter when the answers truly have nothing more to give";
export const introWords = (s: any) => String(s || "").split(/\s+/).filter(Boolean).length;
