import {
  ArrowBigUp, Award, Baby, Bell, BookOpen, Briefcase, Building2, Bus, CalendarDays, CalendarOff, Car, ChartColumn, CircleHelp, ClipboardList, ClipboardPen, Coffee, Crown, FileText, Flag, Flame, Gamepad2,
  Gavel, Gift, Globe, GraduationCap, Hammer, Handshake, Heart, Hospital, Hotel, House, Image, Landmark, Link, Lightbulb, ListChecks, Inbox, Map, Megaphone, MessageSquareText, Mic, Music, Palette,
  PawPrint, Plane, Rocket, Shapes, Shield, Ship, Shirt, ShoppingCart, Siren, Star, Store, Target, Ticket, TrainFront, Trophy, Truck, Users, Utensils, Wallet, Wrench, type LucideIcon,
} from 'lucide-react'

export const ICONS: Record<string, LucideIcon> = {
  House, MessageSquareText, Megaphone, ChartColumn, Target, CalendarOff, CalendarDays, Users, FileText, BookOpen, Shield, Handshake, ArrowBigUp, Shapes, Award, Trophy, Star, Crown,
  Flag, Bell, Ticket, Inbox, ListChecks, ClipboardList, ClipboardPen, Briefcase, GraduationCap, Plane, TrainFront, Bus, Car, Truck, Ship, Rocket, Building2, Hotel, Hospital, Store, ShoppingCart, Landmark, Utensils, Coffee,
  Shirt, Wrench, Hammer, Gavel, Siren, Gamepad2, Palette, Image, Music, Mic, Map, Globe, Link, Lightbulb, Wallet, Gift, Heart, Flame, PawPrint, Baby, CircleHelp,
}
export const Icon = ({ name, size = 19 }: { name: string; size?: number }) => { if (/^(\/|https?:)/.test(name)) return <img src={name} alt="" width={size} height={size} style={{ objectFit: 'contain' }} />; const I = ICONS[name] ?? Shapes; return <I size={size} strokeWidth={1.9} aria-hidden /> }
