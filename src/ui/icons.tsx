import type { ComponentType, SVGProps } from 'react'
import {
  AlertTriangle, Bell, BookOpen, Bookmark, Briefcase, Calendar, Camera, CheckCircle2, Clock, Cloud, Code2, Database,
  DollarSign, FileText, Flag, Flame, Folder, Gift, Globe, GraduationCap, Heart, HelpCircle, Home, Key, Leaf, Lightbulb,
  Link2, Lock, Mail, MapPin, Moon, Music, Pencil, Phone, Rocket, Search, Settings, Shield, ShoppingCart, Star, Sun, Tag,
  Target, ThumbsDown, ThumbsUp, Trophy, User, Users, Zap, BarChart3, Image as ImageIcon,
} from 'lucide-react'

export type IconCmp = ComponentType<SVGProps<SVGSVGElement> & { size?: number | string; strokeWidth?: number | string }>

/** Curated icons a node can wear. Keys are stored in documents as "lucide:<key>". */
export const lucideIcons: Record<string, IconCmp> = {
  star: Star, heart: Heart, flag: Flag, bookmark: Bookmark, lightbulb: Lightbulb, check: CheckCircle2,
  warning: AlertTriangle, question: HelpCircle, target: Target, rocket: Rocket, calendar: Calendar, clock: Clock,
  user: User, users: Users, mail: Mail, phone: Phone, globe: Globe, link: Link2, file: FileText, folder: Folder,
  image: ImageIcon, music: Music, camera: Camera, code: Code2, database: Database, settings: Settings, shield: Shield,
  lock: Lock, key: Key, tag: Tag, trophy: Trophy, zap: Zap, flame: Flame, leaf: Leaf, sun: Sun, moon: Moon, cloud: Cloud,
  money: DollarSign, cart: ShoppingCart, book: BookOpen, learn: GraduationCap, work: Briefcase, home: Home,
  pin: MapPin, up: ThumbsUp, down: ThumbsDown, bell: Bell, gift: Gift, edit: Pencil, search: Search, chart: BarChart3,
}

export const lucideIconNames: Record<string, string> = {
  star: '星星', heart: '爱心', flag: '旗帜', bookmark: '书签', lightbulb: '灯泡', check: '勾选',
  warning: '警告', question: '问号', target: '靶心', rocket: '火箭', calendar: '日历', clock: '时钟',
  user: '用户', users: '用户组', mail: '邮件', phone: '电话', globe: '地球', link: '链接', file: '文件', folder: '文件夹',
  image: '图片', music: '音乐', camera: '相机', code: '代码', database: '数据库', settings: '设置', shield: '盾牌',
  lock: '锁', key: '钥匙', tag: '标签', trophy: '奖杯', zap: '闪电', flame: '火焰', leaf: '叶子', sun: '太阳', moon: '月亮', cloud: '云',
  money: '货币', cart: '购物车', book: '书本', learn: '学习', work: '工作', home: '房屋',
  pin: '地点标记', up: '赞', down: '踩', bell: '铃铛', gift: '礼物', edit: '铅笔', search: '放大镜', chart: '柱状图',
}

export const EMOJIS = [
  '🚀', '💡', '✅', '❓', '⚠️', '⭐', '🔥', '🎯', '📌', '📅', '💬', '❤️', '👍', '👎', '🎉', '🧠', '📈', '📉', '💰', '🔒',
  '🔑', '🌱', '☀️', '🌙', '⚡', '🐛', '🧪', '🛠️', '📚', '🏆', '🚫', '✏️', '🎨', '🎵', '🏠', '✈️', '🍎', '☕', '🔔', '🧩',
]

export function NodeIcon({ icon, size = 16, color }: { icon: string; size?: number; color?: string }) {
  if (icon.startsWith('emoji:')) return <span style={{ fontSize: size, lineHeight: 1 }}>{icon.slice(6)}</span>
  const C = lucideIcons[icon.replace(/^lucide:/, '')]
  return C ? <C size={size} strokeWidth={2.1} style={{ color }} /> : null
}
