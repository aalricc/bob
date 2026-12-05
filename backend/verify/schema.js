import { bool, BOX_OR_NONE, obj, str } from '../contracts/common.js';

export const VERIFY = obj({ worked: bool(), all_done: bool(), sees: str(300), target_box: BOX_OR_NONE });
