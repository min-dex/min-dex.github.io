// Private service binding only. Reuse gateway validation and rollback capture.
import {writerFetch} from './edge-gateway.mjs';
export default {fetch:writerFetch};
