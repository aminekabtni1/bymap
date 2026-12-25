import { ChangeDetectionStrategy, Component, input } from "@angular/core";
type Tone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "pending"
  | "neutral"
  | "accent"
  | "primary";
@Component({
  selector: "ui-badge",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { "[style.--tone]": "'var(--'+tone()+')'" },
  template: "<ng-content/>",
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: color-mix(in srgb, var(--tone) 9%, white);
      color: var(--tone);
      border-radius: var(--pill);
      padding: 4px 10px;
      font-size: var(--meta);
      font-weight: 600;
      white-space: nowrap;
    }
    :host::before {
      content: "";
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
    }
  `,
})
export class Badge {
  readonly tone = input<Tone>("neutral");
}
@Component({
  selector: "ui-card",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: "<ng-content/>",
  styles: `
    :host {
      display: block;
      min-width: 0;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--lg);
      box-shadow: var(--subtle);
      padding: var(--space-5);
    }
  `,
})
export class Card {}
@Component({
  selector: "ui-heading",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div>
      <h1>{{ heading() }}</h1>
      @if (description()) {
        <p>{{ description() }}</p>
      }
    </div>
    <ng-content />`,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      flex-wrap: wrap;
      margin-bottom: var(--space-6);
    }
    p {
      margin-top: 4px;
    }
  `,
})
export class Heading {
  readonly heading = input.required<string>();
  readonly description = input<string>();
}
@Component({
  selector: "ui-empty",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-content select="svg" />
    <h3>{{ heading() }}</h3>
    <p>{{ description() }}</p>
    <ng-content />`,
  styles: `
    :host {
      display: grid;
      justify-items: center;
      text-align: center;
      gap: var(--space-2);
      padding: var(--space-6);
    }
  `,
})
export class Empty {
  readonly heading = input.required<string>();
  readonly description = input.required<string>();
}
@Component({
  selector: "ui-alert",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    "[attr.role]": "tone()==='danger'?'alert':'status'",
    "[style.--tone]": "'var(--'+tone()+')'",
  },
  template: "<ng-content/>",
  styles: `
    :host {
      display: block;
      color: var(--tone);
      background: color-mix(in srgb, var(--tone) 7%, white);
      border-inline-start: 3px solid;
      padding: var(--space-3);
      border-radius: var(--sm);
    }
  `,
})
export class Alert {
  readonly tone = input.required<"success" | "danger" | "warning" | "info">();
}
