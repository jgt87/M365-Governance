// A module's extra groups for one item (ModuleDef.sections), under its facts in the item panel:
// each group is a kit accordion that opens to its rows. The item report shows the same groups.
import { groupSummary, type ItemSection, type SectionCell } from "../../shared/itemSections";
import { EXTERNAL_LINK_ICON } from "../lib/wording";
import { Icon } from "../styles/kit/react/Icon";

function Cell({ cell }: { cell: SectionCell }) {
  if (!cell.href) return <td>{cell.text}</td>;
  return (
    <td>
      <a className="kit-link" href={cell.href} rel="noreferrer" target="_blank">
        {cell.text} <Icon label="opens in a new tab" name={EXTERNAL_LINK_ICON} />
      </a>
    </td>
  );
}

function Section({ section }: { section: ItemSection }) {
  return (
    <section className="item-section">
      <h3 className="kit-h3">{section.title}</h3>
      <p className="kit-muted">{section.intro}</p>
      {section.groups.map((g) =>
        g.rows.length === 0 ? (
          <p className="item-section__empty" key={g.label}>
            <strong>{g.label}</strong> <span className="kit-muted">{groupSummary(g, section.noun)}</span>
          </p>
        ) : (
          <details className="kit-accordion" key={g.label}>
            <summary>
              <span>
                {g.label} <span className="item-section__count">{groupSummary(g, section.noun)}</span>
              </span>
            </summary>
            <div className="kit-accordion__body kit-table-wrap">
              <table className="kit-table">
                <caption className="kit-sr-only">{`${section.title}: ${g.label}`}</caption>
                <thead>
                  <tr>
                    {section.columns.map((c) => (
                      <th key={c} scope="col">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r, i) => (
                    // design: rows have no id of their own; the list does not change while shown.
                    <tr key={i}>
                      {r.map((c, j) => (
                        <Cell cell={c} key={j} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ),
      )}
    </section>
  );
}

export function ItemSections({ sections }: { sections: ItemSection[] }) {
  return (
    <>
      {sections
        .filter((s) => s.groups.length > 0)
        .map((s) => (
          <Section key={s.title} section={s} />
        ))}
    </>
  );
}
