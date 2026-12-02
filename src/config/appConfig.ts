export const appConfig = {
  name: { en: 'Helen House', ar: 'هيلين هاوس' },
  subtitle: { en: 'Student Residence Portal', ar: 'بوابة سكن الطالبات' },
  logo: `${import.meta.env.BASE_URL}helen-logo.png`,
  university: {
    en: 'Jordan University of Science and Technology',
    ar: 'جامعة العلوم والتكنولوجيا الأردنية',
  },
  defaultLanguage: 'en',
  timeZone: 'Asia/Amman',
  features: { devRolePreview: true, plannedServices: true },
} as const

export function dormIdFor(name: string, room: string) {
  const firstName = name.trim().split(/\s+/)[0]
  return firstName && room.trim() ? `${firstName}-${room.trim()}` : ''
}
