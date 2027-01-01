import AxeBuilder from '@axe-core/playwright';
import { atRest } from './fixtures';

/** Axe on the page at rest: a view that is still fading in has for a moment another contrast than the one it is read
    with. Every rule stays on. */
export default class AtRest extends AxeBuilder {
  readonly #page: ConstructorParameters<typeof AxeBuilder>[0]['page'];

  constructor(options: ConstructorParameters<typeof AxeBuilder>[0]) {
    super(options);
    this.#page = options.page;
  }

  override async analyze(): ReturnType<AxeBuilder['analyze']> {
    await atRest(this.#page);
    return super.analyze();
  }
}
