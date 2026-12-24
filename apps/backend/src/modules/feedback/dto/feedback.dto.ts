import { createZodDto } from 'nestjs-zod';
import { CreateFeedbackSchema } from '@my-app/types';

export class CreateFeedbackDto extends createZodDto(CreateFeedbackSchema) {}
