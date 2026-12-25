import {
  Component,
  ChangeDetectionStrategy,
  input,
  signal,
} from "@angular/core";
import { ReactiveFormsModule, FormControl, Validators } from "@angular/forms";
import { LucideInbox, LucideArrowRight, LucideMapPin } from "@lucide/angular";
import { Badge, Card, Empty, Alert, Heading } from "../shared/ui/display";
import { Button } from "../shared/ui/button";
@Component({
  selector: "app-library",
  imports: [
    LucideInbox,
    LucideArrowRight,
    LucideMapPin,
    ReactiveFormsModule,
    Button,
    Badge,
    Card,
    Heading,
    Empty,
    Alert,
  ],
  templateUrl: "./library.html",
  styleUrl: "./library.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Library {
  readonly section = input.required<string>();
  readonly colors = [
    "primary",
    "accent",
    "text",
    "secondary",
    "success",
    "warning",
    "danger",
    "info",
  ];
  readonly variants = [
    "primary",
    "secondary",
    "outline",
    "ghost",
    "danger",
  ] as const;
  readonly note = signal("Select a button to test its feedback.");
  readonly name = new FormControl("", {
    nonNullable: true,
    validators: [Validators.required],
  });
}
