import { PartialType } from '@nestjs/mapped-types';
import { CreateScopedQuestionDto } from './create-scoped-question.dto';

export class UpdateScopedQuestionDto extends PartialType(CreateScopedQuestionDto) {}
