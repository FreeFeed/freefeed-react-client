import { Helmet } from 'react-helmet';

import ArticleBody from './body';
import text from './help.md?raw';
import styles from './view.module.scss';

// The help is written in the article dialect and rendered as an article
export default function ArticleHelpPage() {
  return (
    <article className={styles.article}>
      <Helmet title="Syntax help" />
      <ArticleBody source={text} withNavigation />
    </article>
  );
}
