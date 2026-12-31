/**
 * A stand-in for Mux (src/lib/courses/video/mux.ts), for the unit tests and
 * for e2e/mock-buildbase.mjs: uploads in parts that can go on, a video that
 * is prepared the first time it's asked for and ready the second, captions,
 * and nothing real behind any of it. Settings: MUX_STAND_IN is its address.
 */
import { randomBytes } from 'node:crypto';

const id = (kind) => `${kind}${randomBytes(12).toString('hex')}`;

export function standInMux({ base }) {
  const uploads = new Map();
  const videos = new Map();
  /** What the next video turns out to be. */
  const next = { seconds: 90, broken: false, captions: true };
  /** Every request but parts, for a test to look at. */
  const asked = [];
  let down = false;

  const say = (res, status, body, headers = {}) => {
    res.writeHead(status, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'PUT, GET, OPTIONS',
      'access-control-allow-headers': 'content-range, content-type',
      'access-control-expose-headers': 'range',
      ...headers,
    });
    res.end(typeof body === 'object' ? JSON.stringify(body) : (body ?? ''));
  };
  const bodyOf = async (req) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    return Buffer.concat(parts);
  };

  /** All of an upload is here: the host makes a video of it. */
  function make(upload) {
    const video = {
      id: id('video'),
      upload_id: upload.id,
      passthrough: upload.settings.passthrough,
      status: 'preparing',
      playback_ids: upload.settings.playback_policies.map((policy) => ({
        id: id('play'),
        policy,
      })),
      tracks: [],
      after: { ...next },
      language:
        upload.settings.inputs?.[0]?.generated_subtitles?.[0]?.language_code,
    };
    videos.set(video.id, video);
    Object.assign(upload, { status: 'asset_created', asset_id: video.id });
  }
  function prepared(video) {
    if (video.status !== 'preparing') return;
    if (video.after.broken) {
      video.status = 'errored';
      return;
    }
    Object.assign(video, {
      status: 'ready',
      duration: video.after.seconds,
      tracks: [
        { id: id('t'), type: 'video', max_width: 1280, max_height: 720 },
        ...(video.language && video.after.captions
          ? [
              {
                id: id('text'),
                type: 'text',
                text_type: 'subtitles',
                text_source: 'generated_vod',
                language_code: video.language,
                status: 'ready',
              },
            ]
          : []),
      ],
    });
  }

  async function take(req, res, upload) {
    const range = req.headers['content-range'] ?? '';
    const body = await bodyOf(req);
    const [, from, all] = /^bytes (?:(\d+)-\d+|\*)\/(\d+)$/.exec(range) ?? [
      '',
      '0',
      String(body.length),
    ];
    if (upload.status !== 'waiting') return say(res, 410);
    if (from !== undefined) {
      if (Number(from) !== upload.here) return say(res, 503);
      upload.here += body.length;
    }
    if (upload.here < Number(all))
      return say(
        res,
        308,
        '',
        upload.here ? { range: `bytes=0-${upload.here - 1}` } : {}
      );
    make(upload);
    return say(res, 200);
  }

  /** Answers a request, or false when it isn't for Mux. */
  async function handle(req, res, path) {
    const { method } = req;
    if (path.startsWith('/send/')) {
      if (method === 'OPTIONS') return (say(res, 204), true);
      const upload = uploads.get(path.slice(6));
      if (!upload) return (say(res, 404), true);
      await take(req, res, upload);
      return true;
    }
    const [, thing, one, action] =
      /^\/video\/v1\/(uploads|assets)(?:\/(\w+))?(?:\/(\w+))?$/.exec(path) ??
      [];
    const shown =
      /^\/(play\w+)(\.m3u8|\/thumbnail\.jpg|\/text\/\w+\.vtt)$/.exec(path);
    if (!thing && !shown) return false;
    if (down) return (say(res, 500), true);
    if (shown) {
      const token = new URL(req.url, 'http://x').searchParams.get('token');
      const video = [...videos.values()].find((each) =>
        each.playback_ids.some((play) => play.id === shown[1])
      );
      if (!token || !video) return (say(res, token ? 404 : 403), true);
      if (shown[2].endsWith('.vtt'))
        say(
          res,
          200,
          'WEBVTT\n\n1\n00:00:00.000 --> 00:00:02.000\nMade-up words.\n',
          { 'content-type': 'text/vtt' }
        );
      else say(res, 200, '');
      return true;
    }
    asked.push({ method, path, authorization: req.headers.authorization });
    if (method === 'POST' && thing === 'uploads' && !one) {
      const settings = JSON.parse((await bodyOf(req)).toString());
      const upload = {
        id: id('up'),
        status: 'waiting',
        here: 0,
        settings: settings.new_asset_settings,
        cors_origin: settings.cors_origin,
      };
      uploads.set(upload.id, upload);
      say(res, 201, { data: { ...upload, url: `${base}/send/${upload.id}` } });
      return true;
    }
    const found = (thing === 'uploads' ? uploads : videos).get(one);
    if (!found) return (say(res, 404, { error: {} }), true);
    if (method === 'DELETE') {
      videos.delete(one);
      say(res, 204);
    } else if (action === 'cancel') {
      if (found.status !== 'waiting') return (say(res, 403), true);
      found.status = 'cancelled';
      say(res, 200, { data: found });
    } else {
      say(res, 200, { data: found });
      if (thing === 'assets') prepared(found);
    }
    return true;
  }

  return {
    handle,
    uploads,
    videos,
    next,
    asked,
    /** It answers nothing but errors until it's told otherwise. */
    setDown: (value) => (down = value),
    /** Its message about an upload or a video, as it would send it. */
    message: (type, data) =>
      JSON.stringify({ type, id: id('m'), object: {}, data }),
  };
}
