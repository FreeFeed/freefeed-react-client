import PropTypes from 'prop-types';

import VideoPreview, { canShowURL as videoCanShowURL } from './video';
import TwitterPreview, { canShowURL as twitterCanShowURL } from './twitter';
import InstagramPreview, { canShowURL as instagramCanShowURL } from './instagram';
import GoogleDocsPreview, { canShowURL as googleDocsCanShowURL } from './google-docs';
import YandexMusicPreview, { canShowURL as yandexMusicCanShowURL } from './yandex-music';
import WikipediaPreview, { canShowURL as wikipediaCanShowURL } from './wikipedia';
import TelegramPreview, { canShowURL as telegramCanShowURL } from './telegram';
import TikTokPreview, { canShowURL as tikTokCanShowURL } from './tiktok';
import SoundCloudPreview, { canShowURL as soundCloudCanShowURL } from './soundcloud';
import SpotifyPreview, { canShowURL as spotifyCanShowURL } from './spotify';
import AppleMusicPreview, { canShowURL as appleMusicCanShowURL } from './apple-music';
import { PdfPreview, canShowPdf as pdfCanShowURL } from './pdf';
import FreeFeedPostPreview, {
  canShowURL as postCanShowURL,
  canShowCommentURL as commentCanShowURL,
} from './freefeed-post';
import FreeFeedArticlePreview, { canShowURL as articleCanShowURL } from './freefeed-article';

import EmbedlyPreview from './embedly';

export default function LinkPreview({ allowEmbedly, url }) {
  return <LinkPreviewContent key={url} allowEmbedly={allowEmbedly} url={url} />;
}

LinkPreview.propTypes = {
  allowEmbedly: PropTypes.bool.isRequired,
  url: PropTypes.string.isRequired,
};

function LinkPreviewContent({ allowEmbedly, url }) {
  if (noPreviewForURL(url)) {
    return false;
  }
  // Check article and comment links first (comments have hashes), then post links
  if (articleCanShowURL(url)) {
    return <FreeFeedArticlePreview url={url} />;
  } else if (commentCanShowURL(url)) {
    return <FreeFeedPostPreview url={url} />;
  } else if (postCanShowURL(url)) {
    return <FreeFeedPostPreview url={url} />;
  } else if (videoCanShowURL(url)) {
    return <VideoPreview url={url} />;
  } else if (twitterCanShowURL(url)) {
    return <TwitterPreview url={url} />;
  } else if (instagramCanShowURL(url)) {
    return <InstagramPreview url={url} />;
  } else if (googleDocsCanShowURL(url)) {
    return <GoogleDocsPreview url={url} />;
  } else if (yandexMusicCanShowURL(url)) {
    return <YandexMusicPreview url={url} />;
  } else if (wikipediaCanShowURL(url)) {
    return <WikipediaPreview url={url} />;
  } else if (telegramCanShowURL(url)) {
    return <TelegramPreview url={url} />;
  } else if (tikTokCanShowURL(url)) {
    return <TikTokPreview url={url} />;
  } else if (soundCloudCanShowURL(url)) {
    return <SoundCloudPreview url={url} />;
  } else if (spotifyCanShowURL(url)) {
    return <SpotifyPreview url={url} />;
  } else if (appleMusicCanShowURL(url)) {
    return <AppleMusicPreview url={url} />;
  } else if (pdfCanShowURL({ url })) {
    return <PdfPreview url={url} />;
  }

  if (allowEmbedly) {
    return <EmbedlyPreview url={url} />;
  }

  return false;
}

function noPreviewForURL(url) {
  // Allow FreeFeed article, post, and comment links (they have their own preview)
  if (articleCanShowURL(url) || postCanShowURL(url) || commentCanShowURL(url)) {
    return false;
  }

  return (
    /^https:\/\/([^/]+\.)?freefeed\.net([:/]|$)/i.test(url) ||
    /^https:\/\/([^/]+\.)?reddit\.com([:/]|$)/i.test(url) ||
    /^https:\/\/([^/]+\.)?redd\.it([:/]|$)/i.test(url)
  );
}
