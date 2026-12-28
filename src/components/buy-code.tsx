import { cn, SiteButton, siteInputClasses } from '@levuche/ui';
import {
  CODE_APPLY,
  CODE_FIELD,
  CODE_SEEN,
  type CodeBox,
} from '@/lib/selling/codes';
import { BUYER_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = BUYER_SELLING_WORDS.checkout.code;
const ID = 'discount-code';

/**
 * The box for a discount code on the buy page (#263): folded until there's
 * a code, so a buyer without one isn't sent looking. It sits inside ui's
 * form, over its Continue button. Apply posts the form as it is
 * (`code_check=1`, no checks) and the page comes back with the new price;
 * Continue takes a code that wasn't applied too.
 *
 * Enter in any field presses a form's first button, which would be Apply:
 * the unseen one before it keeps Enter meaning Continue.
 */
export function BuyCode({ code }: { code: CodeBox }) {
  const said = code.problem ?? code.line;
  return (
    <div className="mb-2 flex flex-col gap-2" data-buy-code="">
      <button type="submit" tabIndex={-1} aria-hidden className="sr-only">
        {BUYER_SELLING_WORDS.checkout.button}
      </button>
      <details open={Boolean(code.value)} className="group">
        <summary className="text-site-text flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-2">
          {WORDS.open}
        </summary>
        <div className="flex flex-col gap-1.5 pt-1">
          <label htmlFor={ID} className="text-site-text text-sm font-semibold">
            {WORDS.label}
          </label>
          <div className="flex gap-2">
            <input
              id={ID}
              name={CODE_FIELD}
              data-part="input"
              defaultValue={code.value}
              maxLength={40}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={code.problem ? true : undefined}
              aria-describedby={said ? `${ID}-said` : undefined}
              className={siteInputClasses('flex-1 uppercase')}
            />
            <SiteButton
              type="submit"
              variant="outline"
              name={CODE_APPLY}
              value="1"
              formNoValidate
              className="flex-none"
              data-buy-code-apply=""
            >
              {WORDS.apply}
            </SiteButton>
          </div>
        </div>
      </details>
      {said ? (
        <p
          id={`${ID}-said`}
          role={code.problem ? 'alert' : 'status'}
          className={cn(
            'text-site-text m-0 text-sm leading-normal',
            code.problem && 'font-semibold'
          )}
          data-buy-code-said={code.problem ? 'problem' : 'fine'}
        >
          {said}
        </p>
      ) : null}
      {code.seen === undefined ? null : (
        <input type="hidden" name={CODE_SEEN} value={code.seen} />
      )}
    </div>
  );
}
