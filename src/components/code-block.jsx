import cn from 'classnames';
import PropTypes from 'prop-types';
import { highlightRanges, shiftAndClampRanges } from '../utils/search-highlighter';
import styles from './code-block.module.scss';

/** @argument {{ text: string, className: [string], highlightRanges: [Array<[number, number]>] }} */
export default function CodeBlock({ text, className = '', highlightRanges: ranges = [] }) {
  const clsName = cn(styles.codeBlock, className);

  const firstNewline = text.indexOf('\n');
  const lastNewline = text.lastIndexOf('\n');
  const start = text.slice(0, firstNewline);
  const body = text.slice(firstNewline, lastNewline + 1);
  const end = text.slice(lastNewline + 1);
  const bodyRanges = shiftAndClampRanges(ranges, firstNewline, body.length);

  return (
    <>
      <span className="p-break">
        <br /> <br />
      </span>
      <pre className={clsName}>
        <code>
          <span className="code--backticks">{start}</span>
          {highlightRanges(body, bodyRanges)}
          <span className="code--backticks">{end}</span>
        </code>
      </pre>
    </>
  );
}

CodeBlock.propTypes = {
  text: PropTypes.string.isRequired,
  className: PropTypes.string,
  highlightRanges: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.number)),
};
