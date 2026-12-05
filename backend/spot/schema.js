import { bool, obj, str } from '../contracts/common.js';

export const SPOT = obj({ device_id: str(60), make: str(80), model: str(80), screen_state: str(300), look: str(240), identified: bool() });
