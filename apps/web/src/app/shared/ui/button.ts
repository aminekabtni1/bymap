import { ChangeDetectionStrategy, Component, input } from "@angular/core";
@Component({
  selector: "button[uiButton]",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    "[attr.data-tone]": "variant()",
    "[attr.data-size]": "size()",
    "[disabled]": "disabled()||loading()",
    "[attr.aria-busy]": "loading()",
    "[attr.type]": "type()",
    "[attr.aria-label]": "iconLabel()",
    "[attr.title]": "iconLabel()",
  },
  template: `@if (loading()) {
      <span role="status" aria-label="Loading"></span>
    }
    <ng-content />`,
  styleUrl: "./button.scss",
})
export class Button {
  readonly variant = input<
    "primary" | "secondary" | "outline" | "ghost" | "danger"
  >("primary");
  readonly size = input<"small" | "medium" | "large">("medium");
  readonly type = input<"button" | "submit">("button");
  readonly disabled = input(false);
  readonly loading = input(false);
  readonly iconLabel = input<string>();
}
