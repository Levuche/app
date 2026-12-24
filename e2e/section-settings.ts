// The fewest settings that put each section the app offers on a live page,
// shared by e2e/every-section-live.spec.ts (which makes every new section
// add itself here) and the sample pages of e2e/render-check.spec.ts
// (app#1177).

/**
 * The fewest settings that put each section on a live page, with a picture
 * where it takes one. `picture` is an address from upload_picture.
 */
export const SETTINGS = (
  picture: string
): Record<string, Record<string, unknown>> => ({
  'creator-header': { name: 'Maya Rivers', tagline: 'Ceramics in Pune.' },
  'social-icons': {
    links: [
      { href: 'https://instagram.com/maya', label: 'Instagram' },
      { href: 'https://www.tiktok.com/@maya', label: 'TikTok' },
      { href: 'https://youtube.com/@maya', label: 'YouTube' },
      { href: 'https://x.com/maya', label: 'X' },
      // No platform's mark: shows its name beside the globe (#685).
      { href: 'https://maya.example.com', label: 'Studio' },
    ],
  },
  'social-card': { platform: 'instagram', handle: 'maya' },
  'save-contact': {
    contact: { name: 'Maya Rivers', phone: '+44 20 7946 0000' },
  },
  'link-list': {
    links: [
      { label: 'Book a class', href: 'https://example.com/classes' },
      { label: 'Shop', href: 'https://example.com/shop', image: picture },
    ],
  },
  'link-card': { href: 'https://example.com/workshop', title: 'Workshop' },
  'featured-link': {
    href: 'https://example.com/new',
    title: 'New collection',
    image: picture,
  },
  'action-card': {
    title: 'Work with me',
    detail: 'Portraits and small weddings',
    buttonLabel: 'See dates',
    href: 'https://example.com/dates',
    ribbon: 'Most popular',
  },
  'logo-tile': { href: 'https://example.com/press', title: 'Press' },
  'link-chip': { href: 'https://github.com/', title: 'GitHub' },
  'app-badges': {
    apps: [
      { store: 'app-store', href: 'https://apps.apple.com/app/id284882215' },
      {
        store: 'google-play',
        href: 'https://play.google.com/store/apps/details?id=com.example',
      },
    ],
  },
  'booking-card': { title: 'Portrait session', href: 'https://cal.com/maya' },
  'membership-card': {
    title: 'Club',
    price: '£5',
    perks: ['A monthly workshop'],
    href: 'https://example.com/join',
  },
  collection: { items: [{ title: 'Sunrise print', image: picture }] },
  'site-image': { src: picture, alt: 'A blue square' },
  'image-grid': {
    images: [
      { src: picture, alt: 'One' },
      { src: picture, alt: 'Two' },
    ],
  },
  'text-block': { text: 'Small-batch mugs, **made by hand**.' },
  'section-heading': { title: 'Recent work' },
  'quote-block': { quote: 'Lovely mugs.' },
  spacer: {},
  testimonials: { items: [{ quote: 'So kind.', name: 'Rohan' }] },
  'faq-list': { items: [{ question: 'Do you ship?', answer: 'Yes.' }] },
  'message-card': { channel: 'email', to: 'hello@example.com', name: 'Maya' },
  'form-section': { fields: [{ label: 'Your name' }] },
  'contact-form': { title: 'Write to me' },
  'newsletter-band': { title: 'My letter' },
  'local-time': { city: 'mumbai' },
  'map-card': { place: 'Riverside studio' },
  'qr-code': { value: 'https://example.com' },
  'youtube-video': {
    video: 'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    title: 'Studio tour',
  },
  'spotify-embed': {
    url: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy',
    title: 'Album',
  },
  'soundcloud-embed': {
    url: 'https://soundcloud.com/forss/flickermood',
    title: 'Mix',
  },
  'apple-music-embed': {
    url: 'https://music.apple.com/us/album/1989/1708308989',
    title: 'Album',
  },
  'deezer-embed': {
    url: 'https://www.deezer.com/en/album/302127',
    title: 'Album',
  },
  'amazon-music-embed': {
    url: 'https://music.amazon.com/albums/B0ABCDEFGH',
    title: 'Album',
  },
  'tiktok-video': {
    url: 'https://www.tiktok.com/@scout2015/video/6718335390845095173',
    title: 'Clip',
  },
  'instagram-post': {
    url: 'https://www.instagram.com/p/C1a2b3c4d5e/',
    title: 'Post',
  },
  'link-embed': { url: 'https://vimeo.com/76979871', title: 'Film' },
  'calendar-embed': {
    src: 'https://calendar.google.com/calendar/embed?src=maya%40example.com',
    title: 'Classes',
  },
  'ticket-embed': {
    src: 'https://lu.ma/event/evt-abc123XYZ',
    title: 'Tickets',
  },
  'booking-embed': { src: 'https://cal.com/maya/30min', title: 'Book a call' },
  // Pack sections kept free for now (#1011).
  countdown: { to: '2030-01-01T09:00:00Z', title: 'The course opens in' },
  'logo-strip': { logos: [{ src: picture, alt: 'Morning Mill' }] },
  'text-strip': { items: ['New pots every Friday', 'Classes'] },
  'media-kit': {
    title: 'Work with me',
    numbers: [{ value: '12K', label: 'Followers' }],
  },
  'stats-row': { stats: [{ value: 48, label: 'Classes taught' }] },
  timeline: { items: [{ date: '2021', title: 'First class' }] },
  'goal-tracker': { title: 'A new kiln', target: 1200, current: 300 },
  'progress-list': { items: [{ label: 'Throwing', value: 80 }] },
  'reel-grid': {
    reels: [
      { image: picture, label: 'A bowl', href: 'https://example.com/reel' },
    ],
  },
  'image-carousel': {
    slides: [
      { src: picture, alt: 'A blue bowl' },
      { src: picture, alt: 'A green cup' },
    ],
  },
  'before-after': {
    before: { src: picture, alt: 'The clay' },
    after: { src: picture, alt: 'The bowl' },
  },
  'now-playing': { kind: 'reading', title: 'A book on glazes' },
  'tech-stack': { items: [{ name: 'Stoneware' }, { name: 'Porcelain' }] },
  'discount-code': { code: 'CLAY10', detail: '10% off a class' },
  'tile-gallery': { items: [{ src: picture, alt: 'A blue bowl' }] },
  'video-tile': {
    src: 'https://example.com/videos/bowl.mp4',
    title: 'Throwing a bowl',
  },
  'audio-player': {
    src: 'https://example.com/audio/episode-1.mp3',
    title: 'Episode 1',
  },
  'top-picks': {
    picks: [
      {
        name: 'The kiln I use',
        href: 'https://example.com/kiln',
        affiliate: true,
      },
    ],
  },
  'event-list': {
    data: [
      {
        title: 'Open studio',
        date: 'Sat 6 Feb',
        dateTime: '2027-02-06T10:00',
        timeZone: 'Asia/Kolkata',
        href: 'https://example.com/tickets',
      },
    ],
  },
  'event-card': {
    title: 'Winter market',
    start: '2027-02-13T10:00',
    end: '2027-02-13T16:00',
    timeZone: 'Asia/Kolkata',
    venue: 'Clay Hall',
    city: 'Pune',
    href: 'https://example.com/winter-market',
  },
  'locked-link': {
    label: 'Early access',
    mode: 'code',
    href: 'https://example.com/behind-the-code',
    code: 'Clay 10',
  },
});
