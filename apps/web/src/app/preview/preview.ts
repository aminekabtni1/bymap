import {
  Component,
  ChangeDetectionStrategy,
  signal,
  computed,
} from "@angular/core";
import { Shell } from "../core/shell";
import { navigation, permissionsFor, type Item } from "../core/navigation";
import { Workspace } from "./workspace";
import { Library } from "./library";
@Component({
  imports: [Shell, Workspace, Library],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-shell
    [permissions]="permissions()"
    [active]="active()"
    [extra]="extra"
    (navigate)="go($event)"
  >
    <label toolbar
      >Preview as
      <select
        aria-label="Preview role"
        #role
        (change)="admin.set(role.value === 'admin'); go(first)"
      >
        <option value="admin">Administrator</option>
        <option value="moderator">Moderator</option>
      </select></label
    >
    @if (active() === "Moderation") {
      <app-workspace (library)="go(kit)" />
    } @else {
      <app-library [section]="active()" />
    }
  </app-shell>`,
  styles: `
    label {
      font-size: var(--meta);
      font-weight: 600;
      color: var(--accent);
      display: flex;
      align-items: center;
      gap: 8px;
    }
    select {
      background: var(--violet);
      border: 1px solid #d7d0ed;
      padding: 8px;
      border-radius: var(--radius);
      font: inherit;
      min-height: 40px;
      cursor: pointer;
    }
  `,
})
export class Preview {
  readonly first = navigation[0];
  readonly kit: Item = { icon: "blocks", label: "UI library" };
  readonly extra = [this.kit];
  readonly active = signal<string>(this.first.label);
  readonly admin = signal(true);
  readonly permissions = computed(() =>
    permissionsFor(this.admin() ? "admin" : "moderator"),
  );
  go(item: Item) {
    this.active.set(item.label);
    window.scrollTo(0, 0);
  }
}
