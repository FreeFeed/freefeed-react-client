const image =
  '![Image](https://stable-media.freefeed.net/attachments/11111111-2222-3333-4444-555555555555.jpg)';
const embed = '<Embed>https://youtu.be/dQw4w9WgXcQ</Embed>';

export const articleObjectCases = [
  {
    name: 'gallery with individual and common captions',
    source: `<Gallery>\n${image}\nImage caption\n\n${image}\nSecond caption\n</Gallery>\nGallery caption`,
    types: ['gallery', 'image', 'image'],
    captions: ['Gallery caption', 'Image caption', 'Second caption'],
    captionText: ['Image caption', 'Second caption', 'Gallery caption'],
  },
  {
    name: 'indented embed and formatted caption',
    source: `Before\n  ${embed}\nA **caption** with @alice\n\nAfter`,
    types: ['embed'],
    captions: ['A **caption** with @alice'],
    captionText: ['A caption with @alice'],
  },
  {
    name: 'adjacent objects and multiline embed caption',
    source: `${image}\n${embed}\nFirst *caption*\nsecond line\n${image}\nImage **caption**\nFollowing text`,
    types: ['image', 'embed', 'image'],
    captions: [null, 'First *caption*\nsecond line', 'Image **caption**'],
    captionText: ['First caption second line', 'Image caption'],
  },
  {
    name: 'code in an image caption',
    source: `${image}\n\`${embed}\`\n\nAfter`,
    types: ['image'],
    captions: [`\`${embed}\``],
    captionText: [embed],
  },
  {
    name: 'multiline inline code in an embed caption',
    source: `${embed}\nCaption \`code\n${embed}\ncode\`\n\nAfter`,
    types: ['embed'],
    captions: [`Caption \`code\n${embed}\ncode\``],
    captionText: [`Caption code ${embed} code`],
  },
  {
    name: 'blank lines and Markdown blocks end captions',
    source: `${image}\n\nNot a caption\n\n${embed}\nCaption\n## Heading\n\n\`\`\`\n${embed}\n\`\`\``,
    types: ['image', 'embed'],
    captions: [null, 'Caption'],
    captionText: ['Caption'],
  },
  {
    name: 'reference links in captions',
    source: `${image}\n[Caption][link]\n\n${embed}\n[Video][link]\n\n[link]: https://example.com`,
    types: ['image', 'embed'],
    captions: ['[Caption][link]', '[Video][link]'],
    captionText: ['Caption', 'Video'],
  },
  {
    name: 'image caption in a list continuation',
    source: `- Intro\n  ${image}\n  Caption\n\nAfter`,
    types: ['image'],
    captions: ['  Caption'],
    // The renderers show only top-level images as media, so the list item keeps its text.
    captionText: [],
  },
  {
    name: 'literal embed tags in nested blocks',
    source: `> ${embed}\n\n- ${embed}\n\n## ${embed}\n\n\\${embed}`,
    types: [],
    captions: [],
    captionText: [],
  },
];
