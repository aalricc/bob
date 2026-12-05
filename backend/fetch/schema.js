import { arr, bool, obj, str } from '../contracts/common.js';
import { RLM } from '../config/models.js';

export const FOUND = obj({ found: bool(), source_url: str(500), guide_text: str(RLM.guideChars) });
export const VIDEOS = obj({ found: bool(), urls: arr(str(300), 3) });
