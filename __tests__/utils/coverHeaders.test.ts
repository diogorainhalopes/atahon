import { coverHeaders } from '@utils/coverHeaders';

const open = { Referer: 'https://site.example/', 'User-Agent': 'Firefox', 'sec-fetch-dest': 'image' };
const headers = { ...open, authorization: 'Bearer secret', Cookie: 'session=secret', 'X-Api-Key': 'secret' };
const source = { baseUrl: 'https://site.example', headers };

it.each([
  'https://site.example/cover.jpg',
  'https://SITE.example:443/cover.jpg',
  'https://site.example?cover=1',
])('sends everything to the host of the source: %s', (uri) => {
  expect(coverHeaders(uri, source)).toEqual(headers);
});

it('knows the host of a source that gives a plain http address', () => {
  expect(coverHeaders('https://site.example/cover.jpg', { ...source, baseUrl: 'http://site.example/en' })).toEqual(headers);
});

it.each([
  'https://cdn.example/cover.jpg',
  'https://cdn.site.example/cover.jpg',
  'https://site.example.evil.example/cover.jpg',
  'https://site.example@evil.example/cover.jpg',
  'https://evil.example\\@site.example/cover.jpg',
  'https://evil.example/@site.example/cover.jpg',
  'https://site.example:8443/cover.jpg',
  'http://site.example/cover.jpg',
  'https:///evil.example/cover.jpg',
])('keeps logins from other hosts, but sends what a site checks before it gives a picture: %s', (uri) => {
  expect(coverHeaders(uri, source)).toEqual(open);
});

it.each([undefined, '', 'not an address'])('treats every host as another one when the source has the address %p', (baseUrl) => {
  expect(coverHeaders('https://site.example/cover.jpg', { baseUrl, headers })).toEqual(open);
  expect(coverHeaders('data:image/png;base64,AA', { baseUrl, headers })).toEqual(open);
});
