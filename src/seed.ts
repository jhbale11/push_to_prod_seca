import raw from "./seca-dataset.json";
import { buildModel } from "../shared/model";
import type { Model, RawDataset } from "../shared/types";

// 클라이언트도 동일한 buildModel을 써서 claim id(1000+index)를 서버와 일치시킨다.
export const MODEL: Model = buildModel(raw as unknown as RawDataset, Date.now());
