import {
  Component,
  ChangeDetectionStrategy,
  input,
  computed,
} from "@angular/core";
import type { AuditEvent, Snapshot } from "./audit.api";
const fields: Record<keyof Snapshot, string> = {
  postStatus: "Post status",
  openReports: "Open reports",
  version: "Post version",
  authorStatus: "Author status",
  warningCount: "Warning count",
  planState: "Plan state",
  audience: "Audience",
  scheduled: "Scheduled",
  capped: "Capped",
};
@Component({
  selector: "app-comparison",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` @if (rows().length) {
      <h3>State changes</h3>
      <table>
        <thead>
          <tr>
            <th>Field</th>
            <th>Before</th>
            <th>After</th>
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track row.name) {
            <tr>
              <td>{{ row.name }}</td>
              <td>{{ row.before ?? "—" }}</td>
              <td [class.changed]="row.changed">
                @if (row.changed) {
                  <span aria-label="Changed">→ </span>
                }
                {{ row.after ?? "—" }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    } @else if (event().kind === "access") {
      <p>Access event · No state changes recorded.</p>
    }`,
  styles: `
    :host {
      display: block;
    }
    table {
      white-space: normal;
      margin-top: 10px;
    }
    th,
    td {
      padding: 10px 6px;
    }
    td + td {
      text-transform: capitalize;
    }
    .changed {
      background: var(--active);
      color: var(--hover);
      font-weight: 600;
    }
    @media (max-width: 400px) {
      td,
      th {
        padding: 8px 3px;
        font-size: var(--meta);
      }
    }
  `,
})
export class Comparison {
  readonly event = input.required<AuditEvent>();
  readonly rows = computed(() => {
    const { before, after } = this.event();
    return (Object.keys(fields) as (keyof Snapshot)[]).flatMap((key) => {
      const a = before[key],
        b = after[key];
      return a === undefined && b === undefined
        ? []
        : [
            {
              name: fields[key],
              before: a,
              after: b,
              changed: a !== undefined && b !== undefined && a !== b,
            },
          ];
    });
  });
}
