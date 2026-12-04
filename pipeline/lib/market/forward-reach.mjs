/* forward-reach.mjs — RE-EXPORT SHIM.
 * The forward-scoring primitives live in js/forward-reach.mjs: js/ never imports pipeline/, so a
 * primitive both sides need has to live in js/. Same boundary and same shim shape as pipeline/lib/signal/estimators.mjs. This
 * keeps every existing pipeline importer resolving byte-identically. Do NOT add logic here — edit
 * js/forward-reach.mjs. */
export * from '../../../js/forward-reach.mjs';
