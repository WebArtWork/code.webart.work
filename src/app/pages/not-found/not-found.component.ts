import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TrPipe } from '../../shared/translate/tr.pipe';

@Component({
	imports: [RouterLink, TrPipe],
	templateUrl: './not-found.component.html',
})
export class NotFoundComponent {}
