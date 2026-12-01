export const appConfig = {
  name: { en: 'JUST Dorm Portal', ar: 'بوابة سكن التكنو' },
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
