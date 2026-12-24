import { createZodDto } from 'nestjs-zod';
import { cancelReservationSchema } from '@my-app/types';

export class CancelReservationDto extends createZodDto(cancelReservationSchema) {}
