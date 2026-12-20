// 这套猫窝的短标识（数据目录算出来的，不露路径）：start.mjs 拿它认端口上跑的是不是自己这一套
import { createHash } from 'node:crypto';
import path from 'node:path';

export const homeTag = home => createHash('sha256').update(path.resolve(home)).digest('hex').slice(0, 12);
