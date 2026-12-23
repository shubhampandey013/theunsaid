// Placeholder content created on first run so the site isn't empty. Delete it from /admin.
export const SEED_AUTHOR = {
  id: 'theunsaid',
  name: 'Your Name',
  tagline: 'Writer · Thinker · Night owl',
  bio: 'I write to untangle thoughts that refuse to stay still. This space holds slow, honest essays about time, silence, memory and the quiet questions that arrive after midnight.',
  location: 'Somewhere under a lamp',
  avatar: '/img/author.svg',
  links: [{ label: 'Email', url: 'mailto:you@example.com' }],
};

export const SEED_POSTS = [
  {
    slug: 'on-silence',
    title: 'On Silence, and What It Keeps',
    subtitle: 'The room where unfinished thoughts finally sit down',
    excerpt: 'Silence is not the absence of sound. It is the room where unfinished thoughts finally sit down.',
    date: '2026-12-18',
    author: 'theunsaid',
    tags: ['silence', 'mind'],
    cover: '',
    status: 'published',
    numbered: true,
    markdown: `We spend the day feeding the mind noise — messages, headlines, opinions that were never ours — and then wonder why the night feels crowded. The crowd was invited by us.

## The weight of the unsaid

Every conversation leaves a residue: the sentence we swallowed, the answer that arrived an hour too late. In silence these residues surface, not to punish us, but to be **finished**.

> A thought that is never allowed to complete itself returns, again and again, wearing different clothes.

## A small practice

1. Sit without a screen for ten minutes.
2. Let the first thought arrive. Do not argue with it.
3. Notice which thought returns the most. That one is asking for your attention.

## What silence keeps

Silence keeps what noise throws away.`,
  },
  {
    slug: 'the-weight-of-time',
    title: 'The Weight of Time',
    subtitle: 'Perhaps time has no speed, only weight',
    excerpt: 'We say time flies, yet some hours press on the chest like stone. Perhaps time has no speed, only weight.',
    date: '2026-12-10',
    author: 'theunsaid',
    tags: ['time', 'memory'],
    cover: '',
    status: 'published',
    numbered: false,
    markdown: `We say time flies, yet some hours press on the chest like stone. Perhaps time has no speed — only weight.

## Heavy hours, light years

A single waiting-room afternoon can outlast a whole summer. A decade can vanish between two photographs. What we call duration is really **attention**, measured in the wrong unit.

## What remains

When the years are gone, we do not keep their length. We keep their *texture*: the smell of rain on a certain street, a voice calling a name across a courtyard.

> We are not the sum of our days. We are the sum of the days we noticed.

So the question is not how to find more time, but how to be more present inside the time that is already here.`,
  },
];
