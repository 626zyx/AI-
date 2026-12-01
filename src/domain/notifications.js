/* 合并已有演练通知与扫描通知，排序与目标格式共用。 */
import { notifications as exerciseNotifications } from './store.js';
import { scanService } from './scan-service.js';

export const notificationKey = n => JSON.stringify([n.type, n.at, n.title, n.go]);

export function notifications() {
  const scans=scanService().notifications().map(notice=>({...notice,at:new Date(notice.at).toLocaleString('sv-SE',{timeZone:'Asia/Shanghai',hour12:false}).slice(0,16)}));
  return [...exerciseNotifications(), ...scans].sort((a, b) => new Date(b.sort || b.at) - new Date(a.sort || a.at));
}
